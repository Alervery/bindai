"""Package only explicit public runtime files and notices. Signing stays outside the repo."""
import argparse,hashlib,json,shutil,zipfile,re
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main(apk):
 out=ROOT/'release';out.mkdir(exist_ok=True)
 version=json.loads((ROOT/'extension/manifest.json').read_text(encoding='utf8'))['version']
 edge=out/('Bindai-Edge-'+version+'.zip')
 files=[p for p in (ROOT/'extension').rglob('*') if p.is_file()]
 files += [ROOT/name for name in ['README.md','LICENSE','NOTICE','THIRD_PARTY_NOTICES.md','CHANGELOG.md','codex-bridge/bridge.py']]
 files += [p for folder in ['docs','licenses'] for p in (ROOT/folder).rglob('*') if p.is_file()]
 with zipfile.ZipFile(edge,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
  for p in sorted(files):z.write(p,p.relative_to(ROOT).as_posix())
 android=(ROOT/'android/standalone/mobile/native/app/build.gradle').read_text(encoding='utf8')
 android_version=re.search(r"versionName '([^']+)'",android)[1]
 android_code=int(re.search(r'versionCode (\d+)',android)[1])
 product=out/('Bindai-Android-'+android_version+'.apk')
 if apk.resolve()!=product.resolve():shutil.copyfile(apk,product)
 manifest={'schema':1,'standalone':{'versionName':android_version,'versionCode':android_code,'sha256':sha(product)},'releaseUrl':'https://github.com/Alervery/bindai/releases/latest'}
 for p in [out/'android-updates.json',ROOT/'android/android-updates.json']:p.write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
 assets=[edge,product,out/'android-updates.json']
 (out/'SHA256SUMS.txt').write_text(''.join(sha(p)+'  '+p.name+'\n' for p in assets),encoding='utf8')
 print(json.dumps({'assets':[p.name for p in assets]+['SHA256SUMS.txt'],'sha256':{p.name:sha(p) for p in assets}}))
if __name__=='__main__':
 cli=argparse.ArgumentParser();cli.add_argument('--apk',type=Path,required=True);args=cli.parse_args();main(args.apk)
