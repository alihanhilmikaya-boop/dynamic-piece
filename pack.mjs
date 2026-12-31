import fs from 'fs'; import * as R from 'resedit';
const d='build/win/', exe=R.NtExecutable.from(fs.readFileSync(d+'electron.exe'),{ignoreCert:true}), res=R.NtExecutableResource.from(exe);
const ico=R.Data.IconFile.from(fs.readFileSync('icon.ico')); const g=R.Resource.IconGroupEntry.fromEntries(res.entries)[0];
R.Resource.IconGroupEntry.replaceIconsForResource(res.entries,g.id,g.lang,ico.icons.map(i=>i.data));
const v=R.Resource.VersionInfo.fromEntries(res.entries)[0], l=v.getAllLanguagesForStringValues()[0];
v.setFileVersion(0,3,0,0,l.lang); v.setProductVersion(0,3,0,0,l.lang);
v.setStringValues(l,{FileDescription:'Dynamic Piece',ProductName:'Dynamic Piece',InternalName:'Dynamic Piece',OriginalFilename:'Dynamic Piece.exe',CompanyName:'Dynamic Piece',LegalCopyright:''}); v.outputToResourceEntries(res.entries);
res.outputResource(exe); fs.writeFileSync(d+'Dynamic Piece.exe',Buffer.from(exe.generate())); fs.unlinkSync(d+'electron.exe');
