"""Brandbook compositions, JSON data only. Feed geometry follows rdzen-v6/stroj-b.
Square/landscape coordinates are explicit adaptations requiring review; a story shows the feed composition
inside the Instagram safe band (story_frame).
References and their hashes live in references/; version 2 stays immutable.
"""
import math, re
from pathlib import Path
from PIL import Image, ImageChops
from poster import C, el, width, FONTS
import motyw as M, material as MAT, sym, kit
from render import text, wrap, display, mark, photo, date_parts, LayoutError
NAVY_D='#0B1E55'; NAVY_P='#0E2770'; MUT_B='#AFC0EE'
# Default material of the poster (reference publication 18.10.2026): the three-point arc of the hall.
POSTER_HALL=Path(__file__).resolve().parents[1]/'backgrounds'/'09-luk-za-trzy.png'

def grid(p):
    # (ribbon, metadata, mark centre, mark height, score, names, panel, stripes, footer)
    return {'feed':(74,204,400,270,880,950,1030,1176,1270),
            'story':(270,400,790,270,1350,1420,1500,1746,1840),
            'square':(74,180,330,220,670,730,805,905,990),
            'landscape':(74,190,350,270,725,790,860,896,990)}[p.format_name]

def ribbon(p,label,y,size=40,grey=False):
    M.ribbon(p,p.w/2,y,label,size,fill='#5C5852' if grey else p.accent if p.kit=='B' or p.variant=='live' else M.GOLD,
             ink=C['white'] if grey or p.kit=='B' or p.variant=='live' else C['black'],
             tail='#444444' if grey else '#E0600A' if p.kit=='B' else M.GOLD_D)

def rival(p,cx,cy,h):
    logo=p.assets.get(p.data.get('opponentLogoAssetId') or '')
    if logo:return rival_logo(p,logo,cx,cy,h*.9)
    M.rival_c(p,cx,cy,h,p.data.get('opponentShort') or 'RYWAL',
              **({'fill':'#0A1A4A','line':'#3A5BB8'} if p.kit=='B' else {}))

def logo_ground(im):
    """Plate colour and content box of a logo: transparent logos sit on white, a flat JPG background is kept as the plate."""
    alpha=im.getchannel('A')
    if alpha.getextrema()[0]<250:return (255,255,255),alpha.point(lambda v:255 if v>16 else 0).getbbox()
    rgb=im.convert('RGB');px=rgb.load();w,h=rgb.size
    edge=[px[x,y] for x in range(0,w,max(1,w//60)) for y in (0,h-1)]+[px[x,y] for y in range(0,h,max(1,h//60)) for x in (0,w-1)]
    mid=tuple(sorted(c[i] for c in edge)[len(edge)//2] for i in range(3))
    if sum(sum(abs(c[i]-mid[i]) for i in range(3))<=48 for c in edge)<.9*len(edge):return (255,255,255),None
    return mid,ImageChops.difference(rgb,Image.new('RGB',rgb.size,mid)).convert('L').point(lambda v:255 if v>32 else 0).getbbox()

def rival_logo(p,asset,cx,cy,s):
    """M8 with the owner's supplied logo: the rival's real mark on a stepped plate, legible on dark and paper materials."""
    with Image.open(asset['path']) as src:im=src.convert('RGBA')
    fill,box=logo_ground(im)
    if box:im=im.crop(box)
    iw,ih=im.size
    if min(iw,ih)<48:raise LayoutError('opponentLogoAssetId: Logo rywala ma za małą rozdzielczość. Wgraj większy plik.')
    out=p.out/'rival-logo.png';im.save(out)
    # The plate follows the logo's proportions within limits; its height matches our crest for the pair check.
    w=s*min(1.25,max(.85,iw/ih*.94));x,y=cx-w/2,cy-s/2;c=s*.09
    plate=M.G.poly((x+c,y),(x+w-c,y),(x+w,y+c),(x+w,y+s-c),(x+w-c,y+s),(x+c,y+s),(x,y+s-c),(x,y+c))
    M.shape(p,plate,'#%02X%02X%02X'%fill)
    M.shape(p,M.G.keyline(plate,0,s*.014),'#3A5BB8' if p.kit=='B' else '#5C5852')
    k=min(w*.84/iw,s*.8/ih);p.image(out,cx-iw*k/2,cy-ih*k/2,iw*k,ih*k,fit='meet')
    box=[x,y,x+w,y+s];p.marks=getattr(p,'marks',[])+[('rywal',box)];return box

def foundation(p):
    p.layer('10-material')
    if p.data.get('backgroundAssetId'):
        photo(p,p.data['backgroundAssetId'],0,0,p.w,p.h)
    elif getattr(p,'visual_style',None)=='poster':
        p.image(POSTER_HALL,0,0,p.w,p.h,align='xMaxYMax')
    elif p.paper and p.w>p.h:
        # The paper sheet is portrait: overscan it so its torn edges and black surround stay off a landscape canvas.
        bleed=110;p.image(MAT.MAT/'lineup-paper.png',-bleed,-bleed,p.w+2*bleed,p.h+2*bleed)
    else: MAT.plate(p,'lineup-paper.png' if p.paper else 'plyta-granat.png' if p.kit=='B' else 'plyta-czysta.png')
    if not p.paper:
        tone=NAVY_D if p.kit=='B' else C['black']
        p.rect(0,0,p.w,p.h,p.fade('brand-material',0,0,0,p.h,[(0,tone,.5 if p.kit=='B' else .55),(.5,tone,.1 if p.kit=='B' else .15),(1,tone,.65 if p.kit=='B' else .6)]))
        if p.kit=='B':
            mask=el('mask',id='kit-b-cracks-mask',maskUnits='userSpaceOnUse',x=0,y=0,width=p.w,height=p.h)
            mask.append(el('rect',x=0,y=0,width=p.w,height=p.h,fill=p.fade('kit-b-cracks-fade',0,p.h-530,0,p.h-100,[(0,'#FFFFFF',0),(1,'#FFFFFF',1)])))
            p.defs.append(mask); prev=p.g;p.g=el('g',mask='url(#kit-b-cracks-mask)',opacity=.35);prev.append(p.g)
            sym.place(p,'wzor-pekniecia-B',0,p.h-1050,p.w);p.g=prev
        elif p.family in ('announcement','result') and p.visual_style=='sport':
            M.seams(p,p.w/2,p.h*.46,470,t=2.5,color=C['red'],opacity=.18)
    p.fx=MAT.ink(p,shadow=not p.paper)

def foot(p,note=None):
    p.layer('90-stopka'); *_,sy,fy=grid(p)
    if p.family not in ('report','player') or p.variant=='mvp':
        M.stripes(p,p.m,sy,p.w-2*p.m,color=M.GOLD if p.family=='player' and p.variant=='mvp' else p.accent)
    sym.place(p,'wordmark-kolor' if p.paper else 'wordmark-negatyw',p.m,fy-(44 if p.w>p.h else 40),h=60 if p.w>p.h else 50)
    note=note or ('PODGLĄD ROBOCZY' if p.mode=='preview' else 'BEKAPAKA BOBOLICE')
    # The portrait paper sheet curls at its bottom-right corner; keep the note clear of the fold.
    fold=90 if p.paper and p.h>p.w else 0
    text(p,note,p.w-p.m-fold,fy,20,'body',C['black'] if p.paper else MUT_B if p.kit=='B' else C['muted'],'end',p.w-2*p.m-260-fold)

def mini_header(p,label):
    y=334 if p.story else 150
    mark(p,p.m+76,y,116,'herb2mini')
    text(p,label.upper(),p.m+168,y-10,30,'label',maxw=p.w-2*p.m-138,minimum=24)
    day,_=date_parts(p.data.get('date','')) if p.data.get('date') else ('','')
    text(p,day,p.m+168,y+26,22,'body',maxw=p.w-2*p.m-138)

def metadata(p,value,y):
    if width(value,26,'label',4)<=p.w-2*p.m:
        p.text(value,p.w/2,y,26,'label',spacing=4,anchor='middle',fill=MUT_B if p.kit=='B' else C['muted'])
    else:wrap(p,value,p.w/2,y,p.w-2*p.m,26,'label',maxlines=2,color=MUT_B if p.kit=='B' else p.ink,anchor='middle')

def venue_caps(value):
    """Venue in capitals keeps the brand spelling of KOSiR and CESiR."""
    return re.sub(r'\b(KOS|CES)IR\b',lambda m:m.group(1)+'iR',str(value or '').upper())

# Poster geometry per native format: mark (centre y, height), headline and score (baseline, size),
# chevron y, hero numbers (x offsets, baseline), quarters y (story only) and the meta line y.
POSTER_LAYOUT={
    'feed':{'mark':(215,210),'head':(560,200),'score':(822,290),'chev':860,'stats':((0,360),1045),'meta':1136},
    'story':{'mark':(420,210),'head':(790,200),'score':(1045,290),'chev':1070,'quarters':1190,'stats':((0,360),1475),'meta':1600},
    'square':{'mark':(170,150),'head':(430,160),'score':(640,210),'chev':None,'stats':((0,330),790),'meta':868},
    'landscape':{'mark':(205,190),'head':(530,190),'score':(785,270),'chev':385,'stats':((882,882),(575,775)),'meta':850},
}

def poster(p):
    """Plakat (wzorzec 18.10.2026): herb i kicker, wielki napis z przecięciem, wynik bez przecięcia,
    szewron, dwie liczby meczu, data i hala. Wynik, godzina i hala nigdy nie są przecinane (brandbook)."""
    d=p.data; us,them=d.get('scoreUs'),d.get('scoreThem'); scored=us is not None and them is not None
    headline=('WYGRANA' if scored and us>them else 'PORAŻKA' if scored and us<them else 'WYNIK') if p.variant=='final' else 'PRZERWA' if p.variant=='halftime' else 'NA ŻYWO'
    land=p.w>p.h; L=POSTER_LAYOUT[p.format_name]
    # Dark side for the copy, the hall stays visible on the other side.
    p.layer('15-cien')
    p.rect(0,0,p.w,p.h,p.fade('poster-shade',0,0,p.w,0,[(0,C['black'],1),(.45 if land else .5,C['black'],.92),(.72,C['black'],.55),(1,C['black'],.2)]))
    p.layer('20-naglowek')
    # The mark keeps its protection zone (1/8 of its width) inside the margins and the safe area.
    hy,hh=L['mark'];hx=p.m+hh*.7
    mark(p,hx,hy,hh)
    kx=hx+hh*.72
    if d.get('kicker'):p.text(d['kicker'].upper(),kx,hy-28,28 if hh>160 else 24,'label',fill=M.GOLD,spacing=5)
    text(p,('BEKAPAKA – '+d.get('opponent','')).upper(),kx,hy+18,32 if hh>160 else 28,'label',C['white'],maxw=(p.w*.5 if land else p.w-kx-p.m),minimum=22)
    p.layer('30-napis')
    span=820 if land else p.w-2*p.m
    display(p,headline,p.m,L['head'][0],L['head'][1],C['white'],maxw=span)
    display(p,f'{us}:{them}' if scored else '—',p.m,L['score'][0],L['score'][1],p.accent,maxw=min(span,p.w*.72),cut=False)
    cs=110 if land else 90
    if L['chev']:M.chevrons(p,1065 if land else p.m+cs/2,L['chev'],cs,colors=(p.accent,p.accent))
    p.layer('40-liczby')
    (x1,x2),ys=L['stats'];ys=ys if isinstance(ys,tuple) else (ys,ys)
    for (sx,sy),stat in zip([(p.m+x1 if not land else x1+p.m,ys[0]),(p.m+x2 if not land else x2+p.m,ys[1])],d.get('heroStats') or []):
        size=100 if p.format_name=='square' else 120
        display(p,stat['value'],sx,sy,size,C['white'],maxw=300,cut=False)
        p.text(stat['label'].upper(),sx,sy+(34 if size<120 else 40),22 if size<120 else 24,'label',fill=C['white'],spacing=4,max_width=320)
    if L.get('quarters') and d.get('quarters'):
        qs=d['quarters'][:4];gap=14;bw=(p.w-2*p.m-gap*(len(qs)-1))/len(qs);qy=L['quarters']
        for i,q in enumerate(qs):
            qx=p.m+i*(bw+gap);p.rect(qx,qy,bw,112,'#000000',opacity=.45,stroke='#F7F6F2',**{'stroke-opacity':.35,'stroke-width':2})
            text(p,q.get('label','').upper(),qx+bw/2,qy+34,20,'label',C['muted'],'middle',bw-16)
            display(p,f"{q['us']}:{q['them']}",qx+bw/2,qy+92,52,C['white'],'middle',bw-24,cut=False)
    p.layer('50-meta')
    day,_=date_parts(d.get('date','')) if d.get('date') else ('','')
    items=[i for i in [('data',day.split(' · ')[-1]),('hala',venue_caps(d.get('venue','')))] if i[1]]
    if items:sym.icon_row(p,items,p.m,L['meta'],size=26,text_size=22 if p.format_name=='square' else 24,color=C['white'])

def result(p):
    if p.visual_style=='poster':
        poster(p);return
    d=p.data; ry,my,cy,mh,sy,ny,py,_,_=grid(p); delta=290 if p.w==1080 else 560
    us,them=d.get('scoreUs'),d.get('scoreThem'); final=p.variant=='final'
    label=('WYGRANA' if us>them else 'PORAŻKA' if us<them else 'WYNIK DO POTWIERDZENIA') if final and us is not None and them is not None else 'PRZERWA' if p.variant=='halftime' else 'NA ŻYWO' if p.variant=='live' else 'WYNIK'
    p.layer('20-wstega');ribbon(p,label,ry)
    day,_=date_parts(d.get('date',''));metadata(p,('KONIEC MECZU' if final else d.get('phase') or label)+' · '+(day.split(' · ')[-1] if d.get('date') else '—')+' · '+d.get('venue',''),my)
    if p.visual_style=='photo':
        # Separate player/score layout derived from 02B: vertical score on left, real portrait on right.
        p.layer('30-zawodnik')
        if d.get('number'):M.outline(p,d['number'],p.w*.68,sy,600,p.accent,t=6,anchor='middle',deco=True)
        photo(p,d.get('photoAssetId'),p.w*.36,cy-100,p.w*.64,py-cy+100,d['crop'])
        p.rect(p.m,sy-340,p.w-2*p.m,py-sy+340,p.fade('result-photo-shade',0,sy-340,0,py,[(0,C['black'],0),(1,C['black'],1)]))
        slots=[(us,p.m,sy-270,True),(them,p.m,sy,False)]; size=240
    else:
        p.layer('30-znaki');mark(p,p.w/2-delta,cy,mh);rival(p,p.w/2+delta,cy,mh*1.08)
        slots=[(us,p.w/2-delta,sy,True),(them,p.w/2+delta,sy,False)];size=300 if p.h>=1350 else 230
    p.layer('40-wynik')
    for val,cx,baseline,ours in slots:
        value='—' if val is None else str(val);anchor='start' if p.visual_style=='photo' else 'middle'
        g,_=M.Z.lettering(value,size);limit=380 if p.w==1080 else 500
        actual=min(size,size*limit/(g.bounds[2]-g.bounds[0]))
        lead=us is not None and them is not None and ((us>them and ours) or (them>us and not ours))
        if lead:display(p,value,cx,baseline,actual,p.accent if ours else C['white'],anchor,limit)
        else:M.outline(p,value,cx,baseline,actual,C['white'],t=7,anchor=anchor)
        if p.visual_style=='photo':text(p,'BEKAPAKA' if ours else d.get('opponent','').upper(),cx,baseline+55,30,'label',maxw=380,minimum=24)
    if p.visual_style!='photo':
        M.solid(p,':',p.w/2,sy-60,150,C['white'],anchor='middle',cut=False)
        p.text('BEKAPAKA',p.w/2-delta,ny,34,'label',spacing=4,anchor='middle',shadow=True)
        name=d.get('opponent','').upper();limit=min(380,2*(p.w/2-p.m-delta))
        if name:
            if width(name,34,'label',4)<=limit:p.text(name,p.w/2+delta,ny,34,'label',spacing=4,anchor='middle',fill=MUT_B if p.kit=='B' else C['muted'])
            else:wrap(p,name,p.w/2+delta,ny,limit,34,'label',maxlines=2,color=MUT_B if p.kit=='B' else C['muted'],anchor='middle')

def announcement(p):
    d=p.data;ry,my,_,_,_,_,_,_,_=grid(p);day,time=date_parts(d.get('date',''))
    if p.visual_style=='jersey':
        mini_header(p,'MATCHDAY')
        off=200 if p.story else 0
        advance=sym.lettering(p,'GRAMY',p.m,330+off,120,fill=C['white'],fx=p.fx)
        sym.lettering(p,'W STROJU '+p.kit,p.m+advance+30,330+off,120,fill=p.accent,fx=p.fx)
        M.stripes(p,p.m,360+off,p.w-2*p.m,color=p.accent)
        jersey(p,p.w/2-260,420+off,520,d)
        sym.icon_row_c(p,[('godzina',time),('hala',d.get('venue',''))],p.w/2,1150+off,size=30,text_size=28,shadow=True)
        return
    label={'standard':'ZAPOWIEDŹ MECZU','matchday':'DZIEŃ MECZU','postponed':'MECZ PRZEŁOŻONY','cancelled':'MECZ ODWOŁANY'}[p.variant]
    if p.visual_style=='editorial':
        # 01B is typographic, not a paper recolour of 01A.
        mark(p,p.w/2,445 if p.story else 260,290)
        # Square and landscape are short: a slimmer band keeps the time/venue line below it.
        date=day.split(' · ')[-1][:5];M.outline(p,date,p.w/2,960 if p.story else 730 if p.h==1350 else 650,260 if p.h<=1080 else 330,p.accent,t=7,anchor='middle')
        text(p,day.split(' · ')[0],p.w/2,1040 if p.story else 800 if p.h==1350 else 710,60,'label',anchor='middle',maxw=p.w-2*p.m,minimum=40)
        by,bh=(1130,130) if p.story else (860,130) if p.h==1350 else (730,100)
        M.blade_panel(p,p.m,by,p.w-2*p.m,bh,p.accent)
        band_label(p,'BEKAPAKA — '+d.get('opponent','').upper(),by,bh,p.w-2*p.m-220,size=min(56,bh*.45))
        metadata(p,time+' · '+d.get('venue',''),1400 if p.story else 1120 if p.h==1350 else 870)
        return
    p.layer('20-wstega');ribbon(p,label,ry,grey=p.variant=='cancelled')
    line=day
    if p.variant in ('postponed','cancelled') and d.get('originalDate'):
        line,_=date_parts(d['originalDate']);box=text(p,line,p.w/2,my,26,'label',anchor='middle',maxw=p.w-2*p.m)
        if box:p.rect(box[0]-6,(box[1]+box[3])/2-2,box[2]-box[0]+12,4,p.accent)
    else:metadata(p,line,my)
    cy=770 if p.story else 470 if p.h==1350 else 380 if p.w==1080 else 500
    mh=300 if p.h>=1350 else 270 if p.w==1080 else 300;delta=270 if p.w==1080 else 560
    p.layer('30-druzyny');mark(p,p.w/2-delta,cy,mh);rival(p,p.w/2+delta,cy,mh*1.08)
    if p.w==1080:
        display(p,'VS',p.w/2,cy+40,120 if p.h>=1350 else 110,anchor='middle');M.chevrons(p,p.w/2,cy+80,110,colors=(p.accent,p.accent))
    ny=cy+mh/2+78
    text(p,'BEKAPAKA',p.w/2-delta,ny+20 if p.w>p.h else ny,38,'label',anchor='middle',maxw=330,minimum=24)
    wrap(p,d.get('opponent','').upper(),p.w/2+delta,ny+20 if p.w>p.h else ny,330,38,'label',maxlines=2,anchor='middle')
    px,py,pw,ph,ps=(160,1110,760,210,190) if p.story else (160,810,760,210,190) if p.h==1350 else (200,650,680,170,150) if p.w==1080 else (660,450,600,220,190)
    panel_label='ODWOŁANY' if p.variant=='cancelled' else time or 'GODZINA TBC'
    panel_size=100 if p.variant=='cancelled' else ps
    glyphs,_=M.Z.lettering(panel_label,panel_size)
    # Fit the actual outlined lettering inside the rectangular part of the 24° panel.
    available=pw-ph*M.G.A24*1.6-74
    panel_size=min(panel_size,panel_size*available/(glyphs.bounds[2]-glyphs.bounds[0]))
    p.layer('40-panel');M.panel_text(p,panel_label,px,py,pw,ph,panel_size,p.ink,fx=p.fx,fill=NAVY_D if p.kit=='B' else C['black'],keyline=(10,4,p.accent if p.kit=='B' else M.GOLD))
    if p.variant=='postponed':text(p,'NOWY TERMIN: '+day,p.w/2,py+ph+45,26,'label',anchor='middle',maxw=p.w-2*p.m)
    vy=1420 if p.story else 1120 if p.h==1350 else 870 if p.w==1080 else 740
    if p.variant=='postponed':vy+=70 if p.h<=1080 else 25
    sym.icon_row_c(p,[('hala',d.get('venue',''))],p.w/2,vy,size=30,text_size=28,shadow=True)
    if d.get('entryInfo'):text(p,d['entryInfo'],p.w/2,vy+40,24,'label',anchor='middle',maxw=p.w-2*p.m)

def band_label(p,s,y,h,maxw,size=56,minimum=34):
    """Team line optically centred in the blade band: one line as large as fits, else two lines."""
    f=FONTS['label'];cap=getattr(f['OS/2'],'sCapHeight',0)/f['head'].unitsPerEm or .7
    size=min(size,size*maxw/width(s,size,'label'))
    if size>=minimum:
        text(p,s,p.w/2,y+h/2+cap*size/2,size,'label',anchor='middle',maxw=maxw,minimum=minimum);return
    wrap(p,s,p.w/2,y+h/2-.75*minimum+cap*minimum/2,maxw,minimum,'label',maxlines=2,anchor='middle')

def jersey(p,x,y,w,person):
    k=w/200;number_size=230 if w>=500 else 170 if w>=400 else 110;name_size=44 if w>=500 else 32 if w>=400 else 23;kit.jersey(p,x,y,w,person.get('number',''),person.get('lastName',''),back_ink='#173EA5' if p.kit=='B' else C['black'],acc=p.accent)
    text(p,person.get('lastName','').upper(),x+w/2,y+75*k+name_size*.35,name_size,'label',C['white'],'middle',120*k,minimum=20)
    display(p,person.get('number',''),x+w/2,y+190*k+number_size*.35,number_size,C['white'],'middle',192*k)

def lineup(p,items):
    mini_header(p,'SKŁAD MECZOWY');top=630 if p.story else 430
    if p.variant=='five':
        advance=sym.lettering(p,'PIERWSZA',p.m,top-100,120,fill=C['black'],fx=p.fx)
        sym.lettering(p,'PIĄTKA',p.m+advance+30,top-100,120,fill=p.accent,fx=p.fx)
    else:display(p,'SKŁAD MECZOWY',p.m,top-100,100,C['black'],maxw=p.w-2*p.m)
    M.stripes(p,p.m,top-70,p.w-2*p.m,color=p.accent)
    slots=[(72,top),(415,top),(758,top),(243,top+380),(586,top+380)]
    for (x,y),person in zip(slots,items):
        jersey(p,x,y,250,person);text(p,person.get('position','').upper(),x+125,y+357,20,'label',C['black'],'middle',330)

def player(p):
    d=p.data;off=200 if p.story else 0;mvp=p.variant=='mvp'
    if mvp:
        mvp_player(p);return
    p.layer('20-rama');M.step_frame(p,p.m,150+off,p.w-2*p.m,1000,t=6,color=M.GOLD,step=34,inner=(14,2))
    M.outline(p,d.get('number',''),p.w/2,960+off,860,p.accent,t=6,anchor='middle',deco=True)
    p.layer('40-zawodnik');fr=M.stepped(p.m,150+off,p.w-2*p.m,1000,34);p.clip('player-frame',('path',{'d':M.G.d(M.G.inset(fr,22))}))
    # photo() preserves source proportions and the selected focus; the group applies the stepped clip.
    prev=p.g;p.g=el('g',clip_path='url(#player-frame)');prev.append(p.g)
    if p.visual_style=='photo':photo(p,d.get('photoAssetId'),-40,230+off,1160,1160,d['crop'])
    else:jersey(p,p.w/2-200,390+off,400,d)
    p.g=prev;p.rect(p.m,860+off,p.w-2*p.m,290,p.fade('player-shade',0,860+off,0,1150+off,[(0,C['black'],0),(1,C['black'],.95)]))
    ribbon(p,'MVP MECZU' if mvp else 'NOWY ZAWODNIK' if p.variant=='new' else 'ZAWODNIK BKPK',270 if p.story else 90,34)
    text(p,(d.get('firstName','')+' · '+d.get('position','')).upper(),p.w/2,940+off,32,'label',anchor='middle',maxw=p.w-2*p.m)
    display(p,d.get('lastName',''),p.w/2,1105+off,140,M.GOLD if mvp else C['white'],'middle',p.w-2*p.m)
    if d.get('statistics'):
        cell=(p.w-2*p.m)/len(d['statistics'])
        for i,s in enumerate(d['statistics']):text(p,f"{s['label']} {s['value']}",p.m+cell*(i+.5),1190+off,28,'label',M.GOLD if mvp else p.accent,'middle',cell-20,minimum=24)

def mvp_player(p):
    d=p.data;off=200 if p.story else 0
    p.layer('20-zloto');M.seams(p,p.w/2,620+off,520,t=3,color=M.GOLD,opacity=.35)
    p.layer('30-zawodnik')
    if p.visual_style=='photo':photo(p,d.get('photoAssetId'),40,260+off,1000,1000,d['crop'])
    else:jersey(p,p.w/2-230,360+off,460,d)
    p.rect(0,880+off,p.w,470,p.fade('mvp-shade',0,880+off,0,1180+off,[(0,C['black'],0),(1,C['black'],1)]))
    p.layer('40-odznaka');mark(p,230,200+off,200,'mvp')
    text(p,'ZAWODNIK MECZU',p.w-p.m,150+off,30,'label',M.GOLD,'end',600)
    if d.get('date'):
        day,_=date_parts(d['date']);text(p,day,p.w-p.m,190+off,22,'body',C['muted'],'end',600)
    p.layer('50-nazwisko');display(p,d.get('lastName',''),p.w/2,1080+off,140,M.GOLD,'middle',p.w-2*p.m)
    text(p,(d.get('firstName','')+' · #'+d.get('number','')).upper(),p.w/2,1140+off,32,'label',anchor='middle',maxw=p.w-2*p.m)
    if d.get('statistics'):
        text(p,' · '.join(f"{s['label']} {s['value']}" for s in d['statistics']),p.w/2,1190+off,28,'label',M.GOLD,'middle',p.w-2*p.m,minimum=24)

def report(p,part,index):
    d=part if isinstance(part,dict) else p.data;top=360 if p.story else 150;fh=760
    p.layer('20-zdjecie');fr=M.stepped(p.m,top,p.w-2*p.m,fh,30);p.clip('report-frame',('path',{'d':M.G.d(M.G.inset(fr,14))}))
    prev=p.g;p.g=el('g',clip_path='url(#report-frame)');prev.append(p.g)
    photo(p,d.get('assetId') or p.data.get('photoAssetId'),p.m,top,p.w-2*p.m,fh,p.data['crop']);p.g=prev
    M.shape(p,fr.difference(M.G.inset(fr,8)),C['black'])
    ribbon(p,'RELACJA'+(f' · {index+1}/4' if p.variant=='carousel' else ''),top+730,34)
    wrap(p,d.get('title','').upper(),p.w/2,top+910,p.w-2*p.m,66,'display',maxlines=2,color=C['black'],anchor='middle')
    wrap(p,d.get('body',''),p.w/2,top+1040,p.w-2*p.m,24,'body',maxlines=2,color=C['black'],anchor='middle')

def partners(p,items):
    ribbon(p,'PARTNERZY KLUBU',270 if p.story else 74,34);title=p.data.get('title') or 'GRAJĄ Z NAMI'
    display(p,title,p.w/2,530 if p.story else 300,110,C['black'],'middle',p.w-2*p.m)
    start=680 if p.story else 500;cols=1 if p.variant=='spotlight' else 2;cw=(p.w-2*p.m-24*(cols-1))/cols;ch=190
    for i,item in enumerate(items):
        x=p.m+i%cols*(cw+24);y=start+i//cols*(ch+28);p.rect(x,y,cw,ch,'#FFFFFF')
        a=p.assets.get(item.get('assetId'));path=a['path'] if a else item.get('logoPath')
        if path:
            im=Image.open(path).convert('RGBA');diff=ImageChops.difference(im.convert('RGB'),Image.new('RGB',im.size,'white')).convert('L').point(lambda v:255 if v>18 else 0);box=ImageChops.multiply(im.getchannel('A'),diff).getbbox() or im.getchannel('A').getbbox()
            if box:im=im.crop(box)
            out=p.out/f'optical-{i}.png';im.save(out);iw,ih=im.size;s=min(math.sqrt((cw-80)*(ch-70)*.48/(iw*ih)),(cw-80)/iw,(ch-70)/ih);p.image(out,x+(cw-iw*s)/2,y+(ch-ih*s)/2,iw*s,ih*s)
        else:wrap(p,item['name'],x+cw/2,y+80,cw-50,28,'label',maxlines=3,color=C['black'],anchor='middle')
    if p.variant=='thanks':wrap(p,p.data.get('body',''),p.m,start+math.ceil(len(items)/cols)*(ch+28)+30,p.w-2*p.m,28,'body',maxlines=2,color=C['black'])

def schedule(p,items):
    # The rows share the sheet between the title stripes and the venue line: a month with two matches gets larger cards, not a blank page.
    mini_header(p,'TERMINARZ');compact=p.h<=1080;ty=350 if compact else 530 if p.story else 330
    display(p,p.data.get('title','').upper(),p.m,ty,100,C['black'],maxw=p.w-2*p.m);M.stripes(p,p.m,ty+30,p.w-2*p.m,color=p.accent)
    info=[r for r in (('hala',p.data.get('venue')),('info',p.data.get('entryInfo'))) if r[1]]
    sy=grid(p)[7];top=ty+(95 if compact else 110);n=max(1,len(items));gap=12 if compact else 20
    fit=lambda bottom:(bottom-top-gap*(n-1))/n
    if info and fit(sy-110)<130:info=[]  # a full page keeps the original row height; the venue line yields
    bottom=sy-(110 if info else 40)
    rh=min(150 if compact else 330 if p.story else 250,fit(bottom));s=rh/140
    top+=(bottom-top-n*rh-gap*(n-1))/3
    ds=min(76*s,124);os=min(40*s,64);ts=min(22*s,34);dw=lettering_width('00.00',ds)
    x=max(p.m+288,p.m+28+dw+(64 if s>1.2 else 40))
    for i,row in enumerate(items):
        y0=top+i*(rh+gap);mid=y0+rh/2
        M.blade_panel(p,p.m,y0,p.w-2*p.m,rh,'#FFFFFF' if i%2==0 else '#EFEBE3',left=False)
        day,time=date_parts(row['date']);weekday,_,full=day.partition(' · ')
        display(p,full[:5],p.m+28,mid+ds*.38,ds,p.accent,maxw=dw+20)
        # The blade's 24° cut eats about half its run at mid-height; text stops short of it.
        right=p.w-p.m-rh*.45;rw=150 if row.get('round') else 0;b=mid-ts+os*.36
        text(p,row['opponent'].upper(),x,b,os,'label',C['black'],maxw=right-x-rw,minimum=26)
        text(p,weekday.capitalize()+(' · '+time if time else ''),x,b+ts*2,ts,'body',C['black'])
        text(p,row.get('round',''),right,mid+8,22,'label',C['black'],'end',130)
    if info:sym.icon_row(p,info,p.m,sy-44,size=36,text_size=32,color=C['black'])

def tournament(p):
    d=p.data;off=200 if p.story else 0
    if p.h<=1080:
        tournament_compact(p);return
    if p.visual_style=='photo':photo(p,d.get('photoAssetId'),p.w*.40,200+off,p.w*.60,1000,d['crop'])
    else:M.seams(p,p.w*.75,700+off,350,t=3,color=p.accent,opacity=.18)
    p.rect(0,0,p.w,p.h,p.fade('tournament-shade',0,0,p.w*.8,0,[(0,C['black'],1),(.6,C['black'],.8),(1,C['black'],0)]))
    mini_header(p,'TURNIEJ · EDYCJA '+str(d.get('edition') or '—'))
    wrap(p,d.get('title','').upper(),p.m,560+off,p.w*.60,80 if p.variant=='summary' else 110,'display',maxlines=2)
    M.chevrons(p,p.m+68,800+off,110,colors=(p.accent,p.accent))
    if p.variant=='program':wrap(p,d.get('body',''),p.m,940+off,p.w-2*p.m,30,'body',maxlines=4)
    else:
        for value,label,x in [(d.get('teams'),'DRUŻYN',p.m),(d.get('days'),'DNI',p.m+230)]:
            display(p,str(value) if value is not None else '—',x,1010+off,150,maxw=200);text(p,label,x+4,1050+off,26,'label')
        if d.get('body'):wrap(p,d['body'],p.m,1110+off,p.w-2*p.m,24,'body',maxlines=1)
    text(p,d.get('venue',''),p.m,1150+off,28,'label',maxw=p.w-2*p.m)

def tournament_compact(p):
    d=p.data
    if p.visual_style=='photo':photo(p,d.get('photoAssetId'),p.w*.42,180,p.w*.58,690,d['crop'])
    else:M.seams(p,p.w*.72,550,300,t=3,color=p.accent,opacity=.18)
    p.rect(0,180,p.w,690,p.fade('compact-hero',0,0,p.w*.8,0,[(0,C['black'],1),(.6,C['black'],.8),(1,C['black'],0)]))
    mini_header(p,'TURNIEJ · EDYCJA '+str(d.get('edition') or '—'))
    wrap(p,d.get('title','').upper(),p.m,430,p.w*.60,72,'display',maxlines=2)
    M.chevrons(p,p.m+68,650,90,colors=(p.accent,p.accent))
    if p.variant=='program':wrap(p,d.get('body',''),p.m,750,p.w-2*p.m,30,'body',maxlines=3)
    else:
        for value,label,x in [(d.get('teams'),'DRUŻYN',p.m),(d.get('days'),'DNI',p.m+230)]:
            display(p,str(value) if value is not None else '—',x,825,140,maxw=200);text(p,label,x,865,26,'label')
    text(p,d.get('venue',''),p.w-p.m,875,28,'label',anchor='end',maxw=p.w-2*p.m-450)

def title_lines(s,size,maxw):
    # A spaced dash opens the next line (Polish typesetting), never hangs at the end of one.
    words=re.sub(r'\s+([–—-])\s+',lambda m:' '+m.group(1)+'\u00a0',s.upper()).split(' ');lines=[];line=''
    for word in words:
        candidate=(line+' '+word).strip()
        if line and lettering_width(candidate,size)>maxw:lines.append(line);line=word
        else:line=candidate
    return [l.replace('\u00a0',' ') for l in lines+([line] if line else [])]

def lettering_width(s,size):
    g,_=M.Z.lettering(s,size);return g.bounds[2]-g.bounds[0]

def news_cover(p):
    # Website cover (16:9): tag and date, title, body and facts on the left; the full crest on court seams on the right.
    d=p.data;m=p.m;col=980;day,time=date_parts(d['date']) if d.get('date') else ('','')
    tw=width('AKTUALNOŚĆ',30,'label',3)+114
    M.blade_panel(p,m,118,tw,62,p.accent,left=False)
    p.text('AKTUALNOŚĆ',m+26,160,30,'label',spacing=3,fill=C['white'])
    if day:text(p,day,m+tw+28,160,28,'label',C['black'],maxw=col-tw-28)
    body_lines=0
    if d.get('body'):
        line='';body_lines=1
        for word in d['body'].split():
            candidate=(line+' '+word).strip()
            if line and width(candidate,34,'body')>col:body_lines+=1;line=word
            else:line=candidate
    has_time=bool(time) and time!='00:00'
    rows=[r for r in (('hala',d.get('venue')),('info',d.get('entryInfo'))) if r[1]]
    facts_h=96 if has_time else 38+50*(len(rows)-1) if rows else 0
    # Largest title size whose lines, body and facts all end above the footer stripes.
    for size in (128,116,104,92,84,76):
        lines=title_lines(d.get('title',''),size,col)
        end=250+size+len(lines)*size*1.12+(10+body_lines*51 if body_lines else 0)+50
        if len(lines)<=3 and body_lines<=3 and end<=850-facts_h and all(lettering_width(l,size)<=col for l in lines):break
    else:raise LayoutError('title: Tytuł z opisem nie mieszczą się na okładce strony. Skróć je.')
    y=250+size
    for i,l in enumerate(lines):
        M.solid(p,l,m,y,size,p.accent if len(lines)>1 and i==len(lines)-1 else C['black'],fx=p.fx);y+=size*1.12
    if d.get('body'):y=wrap(p,d['body'],m,y+10,col,34,'body',maxlines=3,color='#3A3835')
    top=max(y+50,620);tx=m
    if has_time:
        M.solid(p,time,m,top+96,128,p.accent,fx=p.fx);tx=m+lettering_width(time,128)+56
        p.rect(tx-28,top+8,4,96,C['black'],opacity=.25)
    for i,row in enumerate(rows):
        sym.icon_row(p,[row],tx,top+(44 if has_time else 38)+i*(52 if has_time else 50),size=36,text_size=34,color=C['black'])
    cx,cy=1470,500
    M.seams(p,cx,cy,340,t=4,color=p.accent,opacity=.32)
    b=M.mark_c(p,'herb2',cx,cy,490,pal='kolor');space=(b[2]-b[0])/8
    p.protected.append([b[0]-space,b[1]-space,b[2]+space,b[3]+space])

def extension(p,part):
    # Explicit draft extensions: numerical tables, quote, photo story, information.
    if p.variant=='news' and p.w>p.h:return news_cover(p)
    from render_v2 import LABELS
    if p.family=='statistics':
        stats_paper(p,part or []);return
    mini_header(p,LABELS[p.post_type]);y=p.top+260;w=p.w-2*p.m
    if p.visual_style=='photo':photo(p,p.data.get('photoAssetId'),p.m,y,w,400,p.data['crop']);y+=470
    if p.variant=='quote':M.step_frame(p,p.m,y-80,w,500,t=6,color=p.accent,step=30)
    title=(p.data.get('firstName','')+' '+p.data.get('lastName','')).strip() if p.variant=='birthday' else p.data.get('title','')
    y=wrap(p,title.upper(),p.m,y,w,72,'display',maxlines=2,color=p.accent)+35
    maxlines=min(8,int((p.bottom-150-y)/45))
    if p.data.get('body') and maxlines<1:raise LayoutError('body: Brak miejsca na treść')
    y=wrap(p,p.data.get('body',''),p.m,y,w,30,'body',maxlines=maxlines)+30
    if p.variant=='quote':text(p,p.data.get('attribution',''),p.m,y,28,'label',p.accent,maxw=w)
    if p.data.get('venue'):text(p,p.data['venue'],p.m,p.bottom-130,28,'label',maxw=w)

GREY_INK='#4B4741'; CREAM='#EFEBE3'

def stats_paper(p,rows):
    """Karty na papierze (wzorzec 18.10.2026): nagłówek z herbem, tytuł z przecięciem i paski, pasy
    naprzemiennie białe i kremowe. Liderzy: czerwona liczba z jednostką, nazwisko, szczegół i NR.
    Porównanie (value2): etykieta, szczegół, nasza wartość na czerwono i wartość rywala na szaro."""
    from render_v2 import LABELS
    d=p.data;w=p.w-2*p.m;story=p.story
    hy=334 if story else 150
    mark(p,p.m+76,hy,116,'herb2mini')
    text(p,(d.get('kicker') or LABELS[p.post_type]).upper(),p.m+168,hy-10,30,'label',C['black'],maxw=w-138,minimum=24)
    if d.get('subtitle'):text(p,d['subtitle'],p.m+168,hy+28,24,'body',GREY_INK,maxw=w-138)
    else:
        day,_=date_parts(d.get('date','')) if d.get('date') else ('','')
        text(p,day,p.m+168,hy+28,22,'body',GREY_INK,maxw=w-138)
    compare=any(r.get('value2') for r in rows)
    ty=hy+250
    display(p,d.get('title',''),p.m,ty,120,C['black'],maxw=w)
    M.stripes(p,p.m,ty+26,w,color=p.accent)
    # Comparison cards carry a column header, so their rows are a little tighter.
    pitch,h=((140,124) if story else (156,138)) if compare else ((150,134) if story else (168,150))
    top=ty+100
    col_them=p.w-p.m-64-87;col_us=col_them-150
    if compare:
        cols=(d.get('columns') or ['BKPK','RYWAL'])+['','']
        p.text(cols[0].upper(),col_us,top-8,22,'label',fill=p.accent,spacing=3,anchor='middle')
        p.text(cols[1].upper(),col_them,top-8,22,'label',fill=C['black'],spacing=3,anchor='middle')
        top+=30
    for i,row in enumerate(rows):
        y=top+i*pitch
        M.blade_panel(p,p.m,y,w,h,'#FFFFFF' if i%2==0 else CREAM,left=False)
        mid=y+h/2
        if compare:
            label_y=mid+(4 if not row.get('detail') else -6)
            text(p,row['label'].upper(),p.m+30,label_y,44,'display',C['black'],maxw=col_us-p.m-130,minimum=28)
            if row.get('detail'):text(p,row['detail'],p.m+30,label_y+38,22,'body',GREY_INK,maxw=col_us-p.m-130)
            display(p,row['value'],col_us,mid+30,84,p.accent,'middle',140,cut=False)
            display(p,row['value2'],col_them,mid+22,60,'#77726B','middle',130,cut=False)
        else:
            vx=p.m+28;display(p,row['value'],vx,mid+36,104,p.accent,maxw=170,cut=False)
            if row.get('unit'):p.text(row['unit'].upper(),vx+(p.boxes[-1]['bounds'][2]-vx)+10,mid+36,32,'display',fill=p.accent)
            nx=p.m+300;nr_w=200 if row.get('number') else 0
            text(p,row['label'].upper(),nx,mid-4,48,'display',C['black'],maxw=w-300-nr_w-80,minimum=28)
            if row.get('detail'):text(p,row['detail'],nx,mid+34,24,'body',GREY_INK,maxw=w-300-nr_w-80)
            if row.get('number'):
                p.text('NR',p.w-p.m-250,mid+12,22,'label',fill=GREY_INK,spacing=3)
                display(p,row['number'],p.w-p.m-208,mid+18,44,C['black'],maxw=90,cut=False)

def compose(p,part,index):
    # Layout variants (design-variants.js): numbers not listed in variants.LAYOUTS keep the legacy composition.
    from variants import layout_for
    layout=layout_for(p);p.page_index=index
    surface=getattr(layout,'surface','paper' if getattr(layout,'paper',False) else None)
    if surface=='paper':p.paper=True;p.ink=C['black']
    elif surface=='dark':p.paper=False;p.ink=C['white']
    foundation(p)
    frame=story_frame(p) if p.format_name=='story' else None
    p.layer('30-tresc')
    if layout:layout(p,part) if getattr(layout,'wants_part',False) else layout(p)
    elif p.family=='announcement':announcement(p)
    elif p.family=='result':result(p)
    elif p.family=='lineup':lineup(p,part or [])
    elif p.family=='player':player(p)
    elif p.family=='report':report(p,part,index)
    elif p.family=='partners':partners(p,part or [])
    elif p.family=='tournament':tournament(p)
    elif p.family=='schedule' and p.variant=='schedule':schedule(p,part or [])
    else:extension(p,part)
    foot(p)
    if frame:frame()

# Instagram/Facebook story: the account bar covers the top ~14% and the reply bar and swipe UI the bottom ~20%.
# Text, marks, stripes and the wordmark stay between STORY_SAFE; material and full-frame photos still bleed.
# The story shows the feed composition (its own information area 72-1278) moved down by STORY_SHIFT: the feed's
# content height fits the safe band, so nothing is scaled and every type keeps its minimum size.
STORY_SAFE=(270,1540); STORY_SHIFT=210; FEED_H=1350

def story_frame(p):
    """Switch the poster to feed geometry for the content layers; the returned call moves them into the story band."""
    start=len(p.root);H=p.h
    p.format_name='feed';p.story=False;p.h=FEED_H;p.top=84;p.bottom=FEED_H-80;p.safe=(72,FEED_H-72)
    p.bleed=(-STORY_SHIFT,H)
    def leave():
        for g in list(p.root)[start:]:
            g.set('transform',f'translate(0,{STORY_SHIFT})')
            for r in shapes(g,'rect'):
                # A shade over the whole feed canvas covers the whole story canvas (gradients pad beyond their ends).
                x,y,w,h=(float(r.get(k,0)) for k in ('x','y','width','height'))
                if x<=0 and y<=0 and x+w>=p.w and y+h>=FEED_H:r.set('y',str(-STORY_SHIFT));r.set('height',str(H))
        # QA geometry (text, protection zones, mark pair, containers) is reported in story coordinates.
        moved={}
        def move(b):
            if id(b) not in moved:moved[id(b)]=type(b)((b[0],b[1]+STORY_SHIFT,b[2],b[3]+STORY_SHIFT))
            return moved[id(b)]
        for it in p.boxes:it['bounds']=move(it['bounds'])
        p.protected=[move(b) for b in p.protected]
        if hasattr(p,'marks'):p.marks=[(n,move(b)) for n,b in p.marks]
        if hasattr(p,'pads'):p.pads=[(n,move(c),move(b),axes) for n,c,b,axes in p.pads]
        p.format_name='story';p.story=True;p.h=H;p.top,p.bottom=STORY_SAFE;p.safe=STORY_SAFE;p.bleed=None
    return leave

def shapes(node,tag):
    """Elements `tag` drawn in the node's coordinates (not inside nested symbols, clip paths or masks)."""
    for child in node:
        name=child.tag.rsplit('}',1)[-1]
        if name==tag:yield child
        elif name in ('g','a'):yield from shapes(child,tag)
