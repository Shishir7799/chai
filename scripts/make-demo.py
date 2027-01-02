"""Build an isolated, sample-only HTML preview from the shop UI."""
from pathlib import Path
root=Path(__file__).resolve().parents[1]
s=(root/'backend/shop/index.html').read_text(encoding='utf8')
def block(a,b,r):
 global s
 i=s.index(a)
 s=s[:i]+r+'\n'+s[s.index(b,i):]
block('<link rel="manifest"', '<style>', '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data: blob:">')
block('async function api(path', 'function logout(', '')
block('function showLogin()', 'const isIOS', "function showLogin(){location.reload();}")
block('function getPos()', 'function bars(', """function getPos(){throw Error('Location is disabled in demo.')}
async function submitPhoto(){throw Error('Camera disabled in demo.');}
function apiBlobUrl(){return Promise.reject();}
""")
block("if ('serviceWorker' in navigator", 'start();', '')
s=s.replace('<script>','<script>\n{\n'+(root/'scripts/demo-data.js').read_text(encoding='utf8')).replace('</script>','}\n</script>')
s=s.replace('data-act="logout">Log out',"""onclick="switchRole()">${st.role==='owner'?'Worker view':'Owner view'}""")
s=s.replace('<title>Chai Shop Manager</title>', '<title>Chai Shop · Interactive demo</title>')

s=s.replace("const installHint = () => standalone ?", "const installHint = () => true ?")

if 'await fetch(' in s or 'navigator.geolocation' in s or 'getUserMedia' in s or 'serviceWorker.register' in s:
    raise RuntimeError('The demo must not access the network or sensors.')
p=root/'examples';p.mkdir(exist_ok=True)
(p/'Chai-Demo.html').write_bytes(s.encode())
