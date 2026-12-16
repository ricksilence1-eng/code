importScripts('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js');
let py,ctrl=null,bytes=null,irq=null;const D=new TextDecoder(),E=new TextDecoder();
const post=(t,o)=>postMessage(Object.assign({t},o||{}));
self.pyInputSync=p=>{
 if(!ctrl){post('out',{s:p+'\n',e:1});return ''}
 Atomics.store(ctrl,0,0);post('input',{p});
 while(Atomics.load(ctrl,0)===0)Atomics.wait(ctrl,0,0,1000);
 return new TextDecoder().decode(bytes.slice(0,ctrl[1]));
};
const SETUP=`
import sys,os,builtins,js,traceback,warnings
os.environ['MPLBACKEND']='AGG'
warnings.filterwarnings('ignore',message='.*non-interactive.*')
for s in (sys.stdout,sys.stderr):
    try: s.reconfigure(write_through=True)
    except Exception: pass
def _i(p=''): return js.pyInputSync(str(p))
builtins.input=_i
def _run(code,name):
    g={'__name__':'__main__','__file__':name,'__builtins__':builtins}
    try:
        exec(compile(code,name,'exec'),g)
    except SystemExit: pass
    except KeyboardInterrupt: sys.stderr.write('\\nStopped\\n')
    except BaseException as ex:
        tb=ex.__traceback__.tb_next
        sys.stderr.write('Traceback (most recent call last):\\n'+''.join(traceback.format_list(traceback.extract_tb(tb)))+''.join(traceback.format_exception_only(type(ex),ex)))
def _missing(code):
    import importlib,importlib.util
    from pyodide.code import find_imports
    importlib.invalidate_caches()
    try: names=find_imports(code)
    except Exception: return []
    r=[]
    for n in names:
        try:
            if importlib.util.find_spec(n) is None: r.append(n)
        except Exception: pass
    return r
def _figs():
    out=[]
    if 'matplotlib.pyplot' in sys.modules:
        import matplotlib.pyplot as plt,io,base64
        for n in plt.get_fignums():
            b=io.BytesIO();plt.figure(n).savefig(b,format='png',dpi=110,bbox_inches='tight');out.append(base64.b64encode(b.getvalue()).decode())
        plt.close('all')
    return out
`;

const ALIAS={bs4:'beautifulsoup4',yaml:'pyyaml',dateutil:'python-dateutil',PIL:'pillow',cv2:'opencv-python',sklearn:'scikit-learn',skimage:'scikit-image',Crypto:'pycryptodome'};
const NOWEB=new Set(['tkinter','turtle','pygame','curses','readline','msvcrt','winreg','_tkinter','kivy','PyQt5','PyQt6','PySide2','PySide6','wx','gi']);
const cb={messageCallback:s=>post('out',{s:s+'\n',i:1}),errorCallback:s=>post('out',{s:s+'\n',e:1})};
async function pipInstall(names){
 await py.loadPackage('micropip',cb);const mp=py.pyimport('micropip');
 for(const n of names){
  try{post('out',{s:'Installing '+n+'...\n',i:1});await mp.install(n);post('out',{s:'Installed '+n+'\n',i:1})}
  catch(x){post('out',{s:"Could not install '"+n+"': "+String(x.message||x).split('\n').filter(Boolean).pop()+"\n",e:1})}
 }
}
async function autoLibs(code){
 let miss=py.globals.get('_missing')(code).toJs();if(!miss.length)return;
 try{await py.loadPackagesFromImports(code,cb)}catch(x){}
 miss=py.globals.get('_missing')(code).toJs();
 const bad=miss.filter(n=>NOWEB.has(n));
 bad.forEach(n=>post('out',{s:"'"+n+"' is not available in the browser (it needs a window or system access).\n",e:1}));
 const rest=miss.filter(n=>!NOWEB.has(n));
 if(rest.length)await pipInstall(rest.map(n=>ALIAS[n]||n));
}
onmessage=async e=>{const m=e.data;
 if(m.t==='init'){
  try{
   if(m.sab){ctrl=new Int32Array(m.sab);bytes=new Uint8Array(m.sab,8)}
   if(m.irq)irq=new Uint8Array(m.irq);
   py=await loadPyodide({indexURL:'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/'});
   py.setStdout({write:b=>{const s=D.decode(b,{stream:true});if(s)post('out',{s});return b.length}});
   py.setStderr({write:b=>{const s=E.decode(b,{stream:true});if(s)post('out',{s,e:1});return b.length}});
   if(irq)py.setInterruptBuffer(irq);
   py.runPython(SETUP);post('ready');
  }catch(err){post('fail',{s:String(err&&err.message||err)})}
 }else if(m.t==='pip'){
  try{await pipInstall(m.names)}catch(err){post('out',{s:String(err&&err.message||err)+'\n',e:1})}
  post('done');
 }else if(m.t==='run'){
  try{
   if(irq)irq[0]=0;
   const orig=new Map();
   for(const f of m.files){py.FS.writeFile(f.n,f.c);orig.set(f.n,f.c)}
   let code=m.code;const pl=[];
   code=code.replace(/^[ \t]*[!%]?pip3? install (.+)$/gm,(_,a)=>{pl.push(...a.split(/\s+/).filter(x=>x&&!x.startsWith('-')));return 'pass'});
   if(pl.length)await pipInstall(pl);
   for(const f of m.files){if(/\.py$/.test(f.n))await autoLibs(f.n===m.name?code:f.c)}
   py.globals.get('_run')(code,m.name);
   const figs=py.globals.get('_figs')().toJs();figs.forEach(d=>post('img',{d}));
   for(const n of py.FS.readdir('.')){
    if(n==='.'||n==='..'||n==='__pycache__')continue;
    try{const st=py.FS.stat(n);if(!py.FS.isFile(st.mode))continue;
     const c=new TextDecoder('utf-8',{fatal:true}).decode(py.FS.readFile(n));
     if(!orig.has(n)||orig.get(n)!==c)post('file',{n,c})}catch(x){}
   }
  }catch(err){post('out',{s:String(err&&err.message||err)+'\n',e:1})}
  post('done');
 }
};
