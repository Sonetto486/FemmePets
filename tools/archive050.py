import hashlib, pathlib, json, zipfile
root=pathlib.Path(__file__).resolve().parents[1]
version=json.loads((root/'desktop/package.json').read_text(encoding='utf-8'))['version']
src=root/'release'/('FemmePets-'+version)
manifest=pathlib.Path(str(src)+'.sha256')
expected={p:h for h,p in (line.split('  ',1) for line in manifest.read_text(encoding='utf8').splitlines())}
assert not any(p.endswith(('.map','check.cjs','measure.cjs','.log')) or '..' in pathlib.Path(p).parts for p in expected)
out=src.parent/(src.name+'-win64.zip')
def digest(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        while data:=f.read(1<<20): h.update(data)
    return h.hexdigest()
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=4) as z:
    for p in expected: z.write(src/p,src.name+'/'+p)
test=root/'qa'/('v'+version)/'解压验证'
with zipfile.ZipFile(out) as z: z.extractall(test)
folder=test/src.name
assert {p.relative_to(folder).as_posix():digest(p) for p in folder.rglob('*') if p.is_file()}==expected
sha=digest(out)
pathlib.Path(str(out)+'.sha256').write_text(sha+'  '+out.name+'\n',encoding='utf8')
print('verified',len(expected),'files',out.stat().st_size,'bytes',sha)
