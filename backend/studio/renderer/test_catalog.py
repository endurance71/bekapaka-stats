import unittest,tempfile,json,subprocess
from pathlib import Path
from PIL import Image
from render import render, LayoutError
ROOT=Path(__file__).resolve().parents[2]
class CatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog=json.loads(subprocess.check_output(['node','studio/catalog-fixtures.js'],cwd=ROOT,text=True))
    def test_all_publication_compositions_and_formats(self):
        with tempfile.TemporaryDirectory() as tmp:
            image=Path(tmp)/'court.png';Image.new('RGB',(1200,800),(75,65,50)).save(image)
            assets={'photo':{'path':str(image),'width':1200,'height':800}}
            partners=[{'id':str(i),'name':'Partner '+str(i)} for i in range(1,5)]
            for t in self.catalog:
                geometries=[]
                for p in t['projects']:
                    for uniform in ['A','B']:
                        p['content']['kit']=uniform
                        for fmt in (['feed','story'] if p['visualStyle']=='jersey' else t['formats']):
                            with self.subTest(publication=t['id'],style=p['visualStyle'],format=fmt,kit=uniform):
                                r=render({'project':p},fmt,tmp,'preview',assets,partners)
                                self.assertTrue(r['files'])
                                for f,qa in zip(r['files'],r['checks']):
                                    self.assertFalse(qa['errors']);self.assertNotIn('<text',Path(f['svg']).read_text())
                                    self.assertEqual((f['width'],f['height']),(1080,1920) if fmt=='story' else (1080,1350) if fmt=='feed' else (1080,1080) if fmt=='square' else (1920,1080))
                                    if fmt=='story':
                                        # Story safe band 250-1670 (render_v3.STORY_SAFE); test_story_safe_zone checks marks and symbols.
                                        for element in qa['text']:
                                            self.assertGreaterEqual(element['bounds'][1],250)
                                            self.assertLessEqual(element['bounds'][3],1670)
                                        footer=next(element for element in qa['text'] if element['text']=='PODGLĄD ROBOCZY')
                                        self.assertGreater(footer['bounds'][1],1450)

                                if fmt=='feed' and uniform=='A':geometries.append(Path(r['files'][0]['svg']).read_text())
                with self.subTest(publication=t['id'],distinct_layouts=True):
                    # Every layout variant of a type (legacy styles and new layouts) draws a different composition.
                    self.assertEqual(len({json.dumps(g) for g in geometries}),len(t['projects']),'Available layouts must differ')
    def test_long_lists_paginate_without_omitting_rows(self):
        t=next(t for t in self.catalog if t['id']=='standings')
        p=t['projects'][0];p['content']['tableRows']=[{'label':'Drużyna '+str(i),'value':str(i),'detail':'8 M · 4 W · 4 P'} for i in range(40)]
        with tempfile.TemporaryDirectory() as tmp:
            r=render({'project':p},'feed',tmp,'preview',{},[])
            self.assertGreater(len(r['files']),1)
            texts=[b['text'] for qa in r['checks'] for b in qa['text']]
            # Paper cards print row labels in capitals (reference publication 18.10.2026).
            for i in range(40):self.assertIn(('Drużyna '+str(i)).upper(),texts)
    def test_poster_and_paper_cards_follow_the_reference(self):
        # Reference publication 18.10.2026: score and numbers are never cut, comparison rows show both teams.
        poster=next(t for t in self.catalog if t['id']=='final')['projects'][2]
        self.assertEqual(poster['visualStyle'],'poster')
        poster['content'].update(scoreUs=56,scoreThem=54,venue='KOSiR Koszalin')
        team=next(t for t in self.catalog if t['id']=='team-stats')['projects'][0]
        team['content'].update(columns=['BKPK','GMVT'],tableRows=[{'label':'Zbiórki w ataku','value':'22','value2':'9','detail':'14 pkt drugiej szansy','unit':'','number':''},{'label':'Przechwyty','value':'13','value2':'6','detail':'','unit':'','number':''}])
        leaders=next(t for t in self.catalog if t['id']=='leaders')['projects'][0]
        leaders['content'].update(tableRows=[{'label':'Filip Karpiński','value':'20','unit':'PKT','detail':'7 zbiórek','number':'69','value2':''}])
        with tempfile.TemporaryDirectory() as tmp:
            for fmt in ['feed','story','landscape']:
                with self.subTest(format=fmt):
                    r=render({'project':poster},fmt,tmp,'preview',{},[])
                    texts=[b['text'] for b in r['checks'][0]['text']]
                    self.assertFalse(r['checks'][0]['errors'])
                    for value in ['WYGRANA','56:54','12:0','KOSiR KOSZALIN']:self.assertIn(value,texts)
            r=render({'project':team},'feed',tmp,'preview',{},[])
            texts=[b['text'] for b in r['checks'][0]['text']]
            for value in ['BKPK','GMVT','ZBIÓRKI W ATAKU','22','9','13','6']:self.assertIn(value,texts)
            r=render({'project':leaders},'feed',tmp,'preview',{},[])
            texts=[b['text'] for b in r['checks'][0]['text']]
            for value in ['FILIP KARPIŃSKI','20','PKT','NR','69']:self.assertIn(value,texts)
    def test_entry_information_remains_readable_in_compact_formats(self):
        # The legacy sport layout and every new layout show confirmed entry information.
        for p in [x for x in next(t for t in self.catalog if t['id']=='preview')['projects'] if x['visualStyle']=='sport' or x.get('designVariant')]:
          p['content']['entryInfo']='WSTĘP WOLNY'
          with tempfile.TemporaryDirectory() as tmp:
            for fmt in ['square','landscape','feed','story']:
              with self.subTest(layout=p.get('designVariant'),format=fmt):
                r=render({'project':p},fmt,tmp,'export',{},[])
                self.assertFalse(r['checks'][0]['errors'])
                self.assertIn('WSTĘP WOLNY',[b['text'] for b in r['checks'][0]['text']])
    def test_overflow_blocks_export(self):
        p=next(t for t in self.catalog if t['id']=='club-statement')['projects'][0]
        p['content']['body']='BARDZODŁUGIEWYRAŻENIE'*150
        with tempfile.TemporaryDirectory() as tmp,self.assertRaises(LayoutError):render({'project':p},'feed',tmp,'export',{},[])

    def test_missing_time_fits_native_announcement_panels(self):
        with tempfile.TemporaryDirectory() as tmp:
            for purpose in ['preview','matchday','postponed','cancelled']:
              # Every sport/editorial layout (legacy and variants) states the missing time the same way.
              for p in [x for x in next(t for t in self.catalog if t['id']==purpose)['projects'] if x['visualStyle']=='sport' or x.get('designVariant')]:
                p['content'].update(date='',originalDate='',opponent='',opponentShort='')
                for uniform in ['A','B']:
                    p['content']['kit']=uniform
                    for fmt in ['feed','story','square','landscape']:
                        with self.subTest(purpose=purpose,layout=p.get('designVariant'),kit=uniform,format=fmt):
                            r=render({'project':p},fmt,tmp,'preview',{},[])
                            self.assertFalse(r['checks'][0]['errors'])
                            self.assertIn('ODWOŁANY' if purpose=='cancelled' else 'GODZINA TBC',[b['text'] for b in r['checks'][0]['text']])

    def test_result_omits_next_match_even_when_saved_in_project(self):
        p=next(t for t in self.catalog if t['id']=='final')['projects'][0]
        p['content']['nextMatch']='Następny mecz: KS DRAWSKO · 16:00'
        with tempfile.TemporaryDirectory() as tmp:
            for fmt in ['feed','story','square','landscape']:
                r=render({'project':p},fmt,tmp,'preview',{},[])
                self.assertNotIn('50-dalej',Path(r['files'][0]['svg']).read_text())
                self.assertNotIn(p['content']['nextMatch'],[b['text'] for b in r['checks'][0]['text']])

    def test_result_preview_with_empty_form_and_partial_scores(self):
        from copy import deepcopy
        empty=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {newPostProject} from './studio/contracts.js'; console.log(JSON.stringify(newPostProject('final')))"],cwd=ROOT,text=True))
        with tempfile.TemporaryDirectory() as tmp:
            for purpose in ['final','halftime','live']:
                t=next(t for t in self.catalog if t['id']==purpose)
                for layout in t['projects']:
                    style=layout['visualStyle']
                    for uniform in ['A','B']:
                        for scores in [(None,None),(86,None),(None,20),(86,20)]:
                            p=deepcopy(empty);p.update(postType=purpose,variant=t['variant'],visualStyle=style)
                            if layout.get('designVariant'):p['designVariant']=layout['designVariant']
                            p['content'].update(kit=uniform,scoreUs=scores[0],scoreThem=scores[1])
                            for fmt in t['formats']:
                                with self.subTest(purpose=purpose,style=style,layout=layout.get('designVariant'),kit=uniform,scores=scores,format=fmt):
                                    r=render({'project':p},fmt,tmp,'preview',{},[])
                                    self.assertFalse(r['checks'][0]['errors'])
                                    self.assertTrue(r['files'])

    def test_story_footer_stays_above_the_reply_bar(self):
        # Owner's review of the 20.12.2026 result story: the footer sat under Instagram's reply bar (y≈1700-1760).
        p=next(t for t in self.catalog if t['id']=='final')['projects'][0]
        with tempfile.TemporaryDirectory() as tmp:
            r=render({'project':p},'story',tmp,'preview',{},[])
            self.assertEqual((r['files'][0]['width'],r['files'][0]['height']),(1080,1920))
            self.assertFalse(r['checks'][0]['errors'])
            footer=next(b for b in r['checks'][0]['text'] if b['text']=='PODGLĄD ROBOCZY')
            self.assertGreater(footer['bounds'][1],1450)
            self.assertLessEqual(footer['bounds'][3],1670)

class OpponentLogoTests(unittest.TestCase):
    """Brand rule M8: the owner's opponent logo replaces the neutral shield on a legible plate."""
    @classmethod
    def setUpClass(cls):
        cls.catalog=json.loads(subprocess.check_output(['node','studio/catalog-fixtures.js'],cwd=ROOT,text=True))
    def logos(self,tmp):
        from PIL import ImageDraw
        flat=Image.new('RGB',(469,351),(140,180,230));ImageDraw.Draw(flat).ellipse((90,40,330,280),fill=(250,130,20));flat.save(Path(tmp)/'flat.jpg',quality=85)
        clear=Image.new('RGBA',(300,300),(0,0,0,0));ImageDraw.Draw(clear).rectangle((60,60,240,240),fill=(20,20,20,255));clear.save(Path(tmp)/'clear.png')
        tiny=Image.new('RGB',(40,30),(10,90,10));tiny.save(Path(tmp)/'tiny.png')
        assets={}
        for k,f in [('flat','flat.jpg'),('clear','clear.png'),('tiny','tiny.png')]:
            with Image.open(Path(tmp)/f) as im:assets[k]={'path':str(Path(tmp)/f),'width':im.width,'height':im.height}
        return assets
    def test_plate_takes_flat_background_or_white(self):
        from render_v3 import logo_ground
        with tempfile.TemporaryDirectory() as tmp:
            a=self.logos(tmp)
            with Image.open(a['flat']['path']) as im:fill,box=logo_ground(im.convert('RGBA'))
            self.assertLess(sum(abs(c-e) for c,e in zip(fill,(140,180,230))),12);self.assertLess(box[2]-box[0],300)
            with Image.open(a['clear']['path']) as im:self.assertEqual(logo_ground(im.convert('RGBA')),((255,255,255),(60,60,241,241)))
    def test_logo_replaces_shield_in_every_match_composition(self):
        from copy import deepcopy
        with tempfile.TemporaryDirectory() as tmp:
            assets=self.logos(tmp)
            for purpose in ['final','halftime','preview','postponed','cancelled']:
                t=next(t for t in self.catalog if t['id']==purpose)
                # The legacy sport layout and every new layout with the mark pair (poster and photo frames excepted).
                for p in [deepcopy(x) for x in t['projects'] if x['visualStyle']=='sport' or (x.get('designVariant') and x['visualStyle'] not in ('poster','photo'))]:
                  for logo in ['flat','clear']:
                    for uniform in ['A','B']:
                        for fmt in t['formats']:
                            with self.subTest(purpose=purpose,layout=p.get('designVariant'),logo=logo,kit=uniform,format=fmt):
                                p['content'].update(kit=uniform,opponentLogoAssetId=None)
                                plain=Path(render({'project':p},fmt,tmp,'preview',assets,[])['files'][0]['svg']).read_text().count('<image')
                                p['content']['opponentLogoAssetId']=logo
                                r=render({'project':p},fmt,tmp,'export',assets,[])
                                self.assertFalse(r['checks'][0]['errors'])
                                svg=Path(r['files'][0]['svg']).read_text()
                                self.assertEqual(svg.count('<image'),plain+1)
                                if logo=='clear':self.assertIn('fill="#FFFFFF"',svg)
    def test_missing_or_tiny_logo(self):
        p=next(t for t in self.catalog if t['id']=='final')['projects'][0]
        with tempfile.TemporaryDirectory() as tmp:
            assets=self.logos(tmp)
            p['content']['opponentLogoAssetId']='retired-or-unknown'
            self.assertTrue(render({'project':p},'feed',tmp,'preview',assets,[])['files'])
            p['content']['opponentLogoAssetId']='tiny'
            with self.assertRaisesRegex(LayoutError,'opponentLogoAssetId'):render({'project':p},'feed',tmp,'preview',assets,[])
