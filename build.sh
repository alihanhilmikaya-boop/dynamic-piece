set -e; cd "$(dirname "$0")"; rm -rf build; mkdir -p build/win; unzip -q "${ELECTRON_ZIP:?Electron win32-x64 zip yolu}" -d build/win
find build/win/locales -type f ! -name 'tr*' ! -name 'en-US*' -delete; rm -f build/win/resources/default_app.asar
cp -r app build/win/resources/app
python3 - <<'P'
import glob
for f in glob.glob('build/win/resources/app/*.ps1'):
    b=open(f,'rb').read().replace(b'\r\n',b'\n').replace(b'\n',b'\r\n'); open(f,'wb').write(b)
P
node pack.mjs; makensis -V2 setup.nsi; ls -l build/*.exe
