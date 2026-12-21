"""Story safe zones (1080×1920, owner's rule of 21.12.2026): the top 250 px and the bottom 250 px stay free of text
and key elements (account bar, reply bar). Every text, mark, protection zone, symbol (wordmark, icons) and the footer stripes of every v3 story
composition stays between STORY_SAFE; material and full-frame photos may still bleed to the canvas edges."""
import unittest,tempfile,json,subprocess,re
import xml.etree.ElementTree as ET
from pathlib import Path
from PIL import Image
from render import render
from render_v3 import STORY_SAFE
ROOT=Path(__file__).resolve().parents[2]
NS='{http://www.w3.org/2000/svg}'
TOP,BOTTOM=STORY_SAFE
BACKGROUND=('00-tlo','10-material')

def shift(g):
    m=re.fullmatch(r'translate\(0,([-\d.]+)\)',g.get('transform') or 'translate(0,0)')
    return float(m.group(1)) if m else None

def drawn(svg):
    """(layer, element, top, bottom) of nested symbols and footer stripes in story coordinates."""
    root=ET.parse(svg).getroot()
    for g in root.findall(NS+'g'):
        layer=g.get('id') or '';dy=shift(g)
        if layer in BACKGROUND:continue
        assert dy is not None,f'unexpected transform on {layer}'
        for e in g.iter():
            tag=e.tag[len(NS):]
            if tag=='svg' or (layer=='90-stopka' and tag=='rect'):
                y,h=float(e.get('y',0)),float(e.get('height',0))
                yield layer,tag,y+dy,y+h+dy

class StorySafeZoneTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog=json.loads(subprocess.check_output(['node','studio/catalog-fixtures.js'],cwd=ROOT,text=True))
    def test_band_matches_instagram(self):
        self.assertEqual(STORY_SAFE,(250,1670))
        tokens=json.loads((ROOT/'studio/brand/02_system/tokens.json').read_text())['grid']['story']
        self.assertEqual((tokens['safeTop'],tokens['safeBottom']),STORY_SAFE)
    def test_every_story_composition_keeps_text_and_marks_in_the_band(self):
        with tempfile.TemporaryDirectory() as tmp:
            image=Path(tmp)/'court.png';Image.new('RGB',(1200,800),(75,65,50)).save(image)
            assets={'photo':{'path':str(image),'width':1200,'height':800}}
            partners=[{'id':str(i),'name':'Partner '+str(i)} for i in range(1,5)]
            count=0
            for t in self.catalog:
                if 'story' not in t['formats']:continue
                for p in t['projects']:
                    p['content']['kit']='A'
                    with self.subTest(publication=t['id'],style=p['visualStyle'],layout=p.get('designVariant')):
                        r=render({'project':p},'story',tmp,'export',assets,partners)
                        for f,qa in zip(r['files'],r['checks']):
                            count+=1
                            self.assertEqual((f['width'],f['height']),(1080,1920));self.assertFalse(qa['errors'])
                            for b in qa['text']:
                                self.assertGreaterEqual(b['bounds'][1],TOP,b['text']);self.assertLessEqual(b['bounds'][3],BOTTOM,b['text'])
                            for b in qa['crest']:
                                self.assertGreaterEqual(b[1],TOP,'mark protection zone');self.assertLessEqual(b[3],BOTTOM,'mark protection zone')
                            self.assertIn('BEKAPAKA BOBOLICE',[b['text'] for b in qa['text']])
                            items=list(drawn(f['svg']))
                            self.assertTrue(any(layer=='90-stopka' and tag=='svg' for layer,tag,_,_ in items),'wordmark')
                            for layer,tag,y0,y1 in items:
                                self.assertGreaterEqual(y0,TOP,f'{layer}/{tag}');self.assertLessEqual(y1,BOTTOM,f'{layer}/{tag}')
            self.assertGreater(count,100)
    def test_full_frame_photo_still_bleeds(self):
        p=next(p for p in next(t for t in self.catalog if t['id']=='final')['projects'] if p.get('designVariant')==7)
        with tempfile.TemporaryDirectory() as tmp:
            image=Path(tmp)/'photo.png';Image.new('RGB',(1200,1600),(40,90,160)).save(image)
            p['content']['photoAssetId']='photo'
            r=render({'project':p},'story',tmp,'export',{'photo':{'path':str(image),'width':1200,'height':1600}},[])
            root=ET.parse(r['files'][0]['svg']).getroot()
            clips={c.get('id'):c.find(NS+'rect') for c in root.iter(NS+'clipPath')}
            layer=next(g for g in root.findall(NS+'g') if g.get('id')=='15-zdjecie')
            img=next(layer.iter(NS+'image'));rect=clips[img.get('clip-path')[5:-1]]
            self.assertEqual(float(rect.get('y'))+shift(layer),0);self.assertEqual(float(rect.get('height')),1920)

if __name__=='__main__':unittest.main()
