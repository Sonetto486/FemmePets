"""Brand the portable Windows build with the existing tray artwork."""
import sys, pathlib, io, struct, win32api, json
from PIL import Image
root=pathlib.Path(__file__).resolve().parents[1]
out=pathlib.Path(sys.argv[1]).resolve()
assert out.parent==root/'release' and out.name.startswith('FemmePets-')
exe=str(out/'FemmePets.exe')
ver=json.loads((out/'resources/app/package.json').read_text(encoding='utf8'))['version']
major,minor,patch=map(int,ver.split('-')[0].split('.'))
build=int(ver.split('-rc.')[1]) if '-rc.' in ver else 0
def wide(s): return (s+'\0').encode('utf-16-le')
def align(b): return b+b'\0'*(-len(b)%4)
def block(key,val=b'',kids=(),istext=True):
    data=align(b'\0'*6+wide(key))+val
    for k in kids: data=align(data)+k
    return struct.pack('<HHH',len(data),len(val)//(2 if istext else 1),istext)+data[6:]
parts={'ProductName':'02 × Femme','CompanyName':'Sonetto486','FileDescription':'02 × Femme 桌宠',
       'InternalName':'FemmePets','OriginalFilename':'FemmePets.exe','FileVersion':ver,'ProductVersion':ver}
strings=block('StringFileInfo',kids=[block('040904B0',kids=[block(k,wide(v)) for k,v in parts.items()])])
var=block('VarFileInfo',kids=[block('Translation',struct.pack('<HH',1033,1200),istext=False)])
fixed=struct.pack('<13I',0xFEEF04BD,0x10000,major<<16|minor,patch<<16|build,major<<16|minor,patch<<16|build,63,2 if build else 0,0x40004,1,0,0,0)
version=block('VS_VERSION_INFO',fixed,[strings,var],False)
art=Image.open(root/'public/sprites/Femme-hat.png').convert('RGBA')
buf=io.BytesIO()
art.save(buf,format='ICO',sizes=[(n,n) for n in [16,24,32,48,64,128,256]])
data=buf.getvalue()
count=struct.unpack_from('<H',data,4)[0]
assert count>=4
group=data[:6]
handle=win32api.BeginUpdateResource(exe,False)
try:
    for i in range(count):
        pos=6+i*16
        length,start=struct.unpack_from('<II',data,pos+8)
        group+=data[pos:pos+12]+struct.pack('<H',i+1)
        win32api.UpdateResource(handle,3,i+1,data[start:start+length],1033)
    win32api.UpdateResource(handle,14,1,group,1033)
    win32api.UpdateResource(handle,16,1,version,1033)
except Exception:
    win32api.EndUpdateResource(handle,True)
    raise
win32api.EndUpdateResource(handle,False)
print('version',ver,'icons',count)
