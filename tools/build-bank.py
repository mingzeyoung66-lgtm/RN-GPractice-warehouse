"""Build the public metadata index. Each JSON shard is a separately cacheable release unit."""
import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "bank"
SKILLS = ["Recognize cues", "Analyze cues", "Prioritize hypotheses", "Generate solutions", "Take action", "Evaluate outcomes"]
NEEDS = ["Management of Care", "Safety and Infection Prevention and Control", "Health Promotion and Maintenance", "Psychosocial Integrity", "Basic Care and Comfort", "Pharmacological and Parenteral Therapies", "Reduction of Risk Potential", "Physiological Adaptation"]
SECTIONS = ["成人护理", "基础护理", "妇产科", "儿童护理", "精神科", "药理学"]
TYPES = ["Multiple choice", "Multiple response SATA", "Select N", "Multiple response grouping", "Matrix multiple choice", "Matrix multiple response", "Drop-down cloze", "Drop-down rationale", "Drop-down table", "Drag-and-drop cloze", "Drag-and-drop rationale", "Highlight text", "Highlight table", "Bow-tie", "Trend", "Ordered response", "Numeric response"]
def build(minimum, check, batch=False):
    entries, seen, signatures, cases, files = [], set(), set(), defaultdict(list), []
    for group in ["legacy", "items"]:
        for path in sorted((ROOT/group).glob("*.json")):
            raw = path.read_bytes()
            revision = hashlib.sha256(raw).hexdigest()
            files.append({"path":path.relative_to(ROOT).as_posix(),"sha256":revision})
            for q in json.loads(raw):
                ident = q["id"]
                def require(condition, message):
                    if not condition: raise ValueError(f"{ident}: {message}")
                require(ident not in seen and ident, "duplicate or empty ID")
                seen.add(ident)
                for field in ["why", "whyZh","stem","topic","reviewStatus"]:
                    require(isinstance(q[field],str) and q[field].strip(), field)
                require(any('\u3400' <= ch <= '\u9fff' for ch in q['whyZh']), "Chinese rationale")
                require(q['section'] in SECTIONS and q['category'] in NEEDS, "taxonomy")
                require(q['format'] in ["NGN","Traditional"] and q['type'] in TYPES, "interaction")
                require(q['skill'] in SKILLS+["Integrated clinical judgment"], "skill")
                require(q['original'] is True and q['version']>=1 and 1<=q['chapter']<=10, "provenance")
                require(1<=q['difficulty']<=10 and len(q['dimensions'])==5 and all(1<=v<=10 for v in q['dimensions']), "rubric")
                if group=="items": require(str(q['source']).startswith('https://'), "clinical source")
                require(q['records'] and all(len(r)==2 and all(isinstance(t,str) and t.strip() for t in r) for r in q['records']), "records")
                signature = json.dumps([q['stem'].casefold().strip(), q['records'], q['parts']],sort_keys=True)
                require(signature not in signatures,"duplicate content")
                signatures.add(signature)
                require(q['parts'] and q['rule'] in ['zero','zeroOne','plus','rationale','zero-one','plusMinus'], "parts or rule")
                for p in q['parts']:
                    opts,keys,n = p['options'],p['keys'],p['n']
                    require(len(opts)>=2 and all(isinstance(v,str) and v.strip() for v in opts), "options")
                    require(keys and len(set(keys))==len(keys) and all(type(k)==int and 0<=k<len(opts) for k in keys), "keys")
                    require(n is None or n==len(keys), "selection count")
                if q['type']=='Bow-tie': require([p['n'] for p in q['parts']]==[2,1,2],"five bow-tie slots")
                if q['type'].startswith('Matrix'): require(all(p['options']==q['parts'][0]['options'] for p in q['parts']),"matrix columns")
                if q.get('case'): cases[q['case']].append((q['step'],q['skill']))
                meta={k:q[k] for k in ['id','version','format','section','category','topic','skill','type','difficulty','case','step','tags'] if k in q}
                meta['file']=len(files)-1
                entries.append(meta)
    for group, steps in cases.items():
        if not batch and sorted(steps)!=list(enumerate(SKILLS,1)): raise ValueError(f"Incomplete or misordered case {group}: {steps}")
    if len(entries)<minimum: raise ValueError("Question count below release threshold")
    content=json.dumps({"version":"6.0","files":files,"items":entries},ensure_ascii=False,separators=(',',':'))+'\n'
    target=ROOT/'catalog.json'
    if batch: return
    if check:
        if not target.exists() or target.read_text()!=content: raise ValueError("Rebuild the catalog")
    else: target.write_text(content)
    print(json.dumps({"items":len(entries),"cases":len(cases),**{key:dict(Counter(q[key] for q in entries)) for key in ['format','section','type','difficulty']}},ensure_ascii=False))
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--minimum',type=int,default=150)
    p.add_argument('--check',action='store_true')
    p.add_argument("--batch",action="store_true")
    args=p.parse_args()
    build(args.minimum,args.check,args.batch)
