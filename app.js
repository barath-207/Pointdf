const canvas = document.getElementById('drawCanvas');
const ctx = canvas.getContext('2d');
const TOOL_DEFS = {
  pen: { width: 2.6, alpha: 1 }, highlighter: { width: 17, alpha: .32 },
  marker: { width: 7, alpha: .85 }, eraser: { width: 26, alpha: 1 }
};
const state = { tool:'highlighter', color:'#eeb13c', zoom:1, tabs:[{name:'Canvas 1',strokes:[],redo:[]}], activeTab:0 };
const tab = () => state.tabs[state.activeTab];
function fitCanvas() {
  const rect=canvas.getBoundingClientRect(), dpr=devicePixelRatio||1;
  canvas.width=Math.max(1,Math.round(rect.width*dpr)); canvas.height=Math.max(1,Math.round(rect.height*dpr));
  ctx.setTransform(dpr,0,0,dpr,0,0); redraw();
}
function drawStroke(s) {
  const pts=s.points; if(!pts.length)return;
  ctx.save(); ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=TOOL_DEFS[s.tool].width;
  if(s.tool==='eraser'){ctx.globalCompositeOperation='destination-out';ctx.strokeStyle='#000';ctx.globalAlpha=1;}
  else {ctx.globalCompositeOperation='source-over';ctx.strokeStyle=s.color;ctx.globalAlpha=TOOL_DEFS[s.tool].alpha;}
  ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
  if(pts.length===1)ctx.lineTo(pts[0].x+.01,pts[0].y+.01);
  else {for(let i=1;i<pts.length-1;i++){const mx=(pts[i].x+pts[i+1].x)/2,my=(pts[i].y+pts[i+1].y)/2;ctx.quadraticCurveTo(pts[i].x,pts[i].y,mx,my);}const last=pts[pts.length-1];ctx.lineTo(last.x,last.y);}
  ctx.stroke();ctx.restore();
}
let redrawQueued=false;
function scheduleRedraw(){if(redrawQueued)return;redrawQueued=true;requestAnimationFrame(()=>{redrawQueued=false;redraw();});}
function redraw(){ctx.clearRect(0,0,canvas.width,canvas.height);for(const s of tab().strokes)drawStroke(s);}
function pointFromEvent(e){const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
let activeStroke=null;
canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;canvas.setPointerCapture(e.pointerId);activeStroke={tool:state.tool,color:state.color,points:[pointFromEvent(e)]};tab().strokes.push(activeStroke);tab().redo.length=0;scheduleRedraw();});
canvas.addEventListener('pointermove',e=>{if(!activeStroke)return;activeStroke.points.push(pointFromEvent(e));scheduleRedraw();});
function endStroke(){if(activeStroke){activeStroke=null;scheduleRedraw();}}
canvas.addEventListener('pointerup',endStroke);canvas.addEventListener('pointercancel',endStroke);
function undo(){const s=tab().strokes.pop();if(s){tab().redo.push(s);scheduleRedraw();}}
function redoStroke(){const s=tab().redo.pop();if(s){tab().strokes.push(s);scheduleRedraw();}}
document.querySelectorAll('[data-action="undo"]').forEach(b=>b.addEventListener('click',undo));
document.querySelectorAll('[data-action="redo"]').forEach(b=>b.addEventListener('click',redoStroke));
window.addEventListener('keydown',e=>{if(!(e.ctrlKey||e.metaKey))return;const k=e.key.toLowerCase();if(k==='z'){e.preventDefault();e.shiftKey?redoStroke():undo();}else if(k==='y'){e.preventDefault();redoStroke();}});
function selectCanvasTool(name){if(!TOOL_DEFS[name])return;state.tool=name;document.querySelectorAll('.tool-btn[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===name));document.querySelectorAll('.app-tool').forEach(b=>b.classList.toggle('active',b.dataset.canvasTool===name));}
document.querySelectorAll('.tool-btn[data-tool]').forEach(b=>b.addEventListener('click',()=>selectCanvasTool(b.dataset.tool)));
document.querySelectorAll('.swatch').forEach(sw=>sw.addEventListener('click',()=>{state.color=sw.dataset.color;document.querySelectorAll('.swatch').forEach(b=>b.classList.toggle('active',b===sw));if(state.tool==='eraser')selectCanvasTool('pen');}));
document.getElementById('clearStrokes').addEventListener('click',()=>{tab().strokes=[];tab().redo=[];scheduleRedraw();});
document.querySelectorAll('.app-tool').forEach(btn=>btn.addEventListener('click',()=>{document.querySelectorAll('.app-tool').forEach(b=>b.classList.toggle('active',b===btn));if(btn.dataset.canvasTool)selectCanvasTool(btn.dataset.canvasTool);}));
const tabsBar=document.getElementById('canvasTabs'),addTabBtn=document.getElementById('addTab');
function renderTabs(){tabsBar.querySelectorAll('.tab-chip').forEach(n=>n.remove());state.tabs.forEach((t,i)=>{const chip=document.createElement('button');chip.className='tab-chip'+(i===state.activeTab?' active':'');chip.textContent=t.name+' ⌄';chip.addEventListener('click',()=>{state.activeTab=i;renderTabs();redraw();updateLayers();});tabsBar.insertBefore(chip,addTabBtn);});}
function updateLayers(){const show=state.activeTab===0?'':'none';document.getElementById('notesLayer').style.display=show;document.getElementById('extraLayer').style.display=show;}
addTabBtn.addEventListener('click',()=>{state.tabs.push({name:'Canvas '+(state.tabs.length+1),strokes:[],redo:[]});state.activeTab=state.tabs.length-1;renderTabs();redraw();updateLayers();});

const pdfState={doc:null,pageNum:1,baseScale:.82,renderTask:null,pendingScrollY:0};
const pdfPageEl=document.getElementById('pdfPage'),pdfLiveEl=document.getElementById('pdfLive'),pdfCanvasEl=document.getElementById('pdfCanvas'),linkLayerEl=document.getElementById('linkLayer'),pdfErrorEl=document.getElementById('pdfError'),pdfViewportEl=document.querySelector('.pdf-viewport'),thumbRailEl=document.querySelector('.thumb-rail');
function parsePdfUrl(raw){
  raw=(raw||'').trim();let page=null,zoomPct=null,offY=0,url=raw;
  const hi=raw.indexOf('#');if(hi>=0){const p=new URLSearchParams(raw.slice(hi+1));url=raw.slice(0,hi);if(p.get('page'))page=parseInt(p.get('page'),10)||null;const z=p.get('zoom');if(z){const a=z.split(',');zoomPct=parseFloat(a[0])||null;if(a.length>=3)offY=parseFloat(a[2])||0;}}
  const qi=url.indexOf('?');if(qi>=0){const p=new URLSearchParams(url.slice(qi+1));if(!page&&p.get('page'))page=parseInt(p.get('page'),10)||null;if(!zoomPct&&p.get('zoom'))zoomPct=parseFloat(p.get('zoom').split(',')[0])||null;}
  return{url,page:page||1,zoomPct:zoomPct||100,offY:offY||0};
}
function showPdfError(msg){pdfErrorEl.textContent=msg;pdfErrorEl.classList.remove('hidden');}
function clearPdfError(){pdfErrorEl.classList.add('hidden');}
function setFileName(name){document.getElementById('fileName').textContent=name;}
function updateIndicator(){document.getElementById('pageNum').textContent=pdfState.doc?pdfState.pageNum:1;document.getElementById('pageTotal').textContent=pdfState.doc?pdfState.doc.numPages:1;}
async function renderLinks(page,viewport){
  linkLayerEl.innerHTML='';let annots=[];try{annots=await page.getAnnotations({intent:'display'});}catch(e){return;}
  for(const a of annots){if(a.subtype!=='Link'||(!a.url&&!a.unsafeUrl&&!a.dest))continue;const r=viewport.convertToViewportRectangle(a.rect),el=document.createElement('a');el.href=a.url||a.unsafeUrl||'#';el.title=a.url||a.unsafeUrl||'Go to page';el.style.left=Math.min(r[0],r[2])+'px';el.style.top=Math.min(r[1],r[3])+'px';el.style.width=Math.abs(r[2]-r[0])+'px';el.style.height=Math.abs(r[3]-r[1])+'px';el.addEventListener('click',async e=>{e.preventDefault();e.stopPropagation();if(a.url||a.unsafeUrl)handleExternalLink(a.url||a.unsafeUrl);else if(a.dest&&pdfState.doc){try{const d=await pdfState.doc.getDestination(a.dest);if(d&&d[0])goToPage((await pdfState.doc.getPageIndex(d[0]))+1);}catch(_){}}});linkLayerEl.appendChild(el);}
}
function handleExternalLink(url){if(/\.pdf(\?|#|$)/i.test(url))openPdf(url);else window.open(url,'_blank','noopener');}
async function renderThumbs(current){
 const doc=pdfState.doc;thumbRailEl.querySelectorAll('.thumb').forEach(n=>n.remove());
 for(let n=Math.max(1,current-2);n<=Math.min(doc.numPages,current+2);n++){const wrap=document.createElement('div');wrap.className='thumb'+(n===current?' active':'');wrap.dataset.page=String(n);wrap.innerHTML='<div class="thumb-page live"></div><span class="thumb-num">'+n+'</span>';thumbRailEl.appendChild(wrap);try{const pg=await doc.getPage(n),vp=pg.getViewport({scale:52/pg.getViewport({scale:1}).width}),c=document.createElement('canvas'),dpr=devicePixelRatio||1;c.width=Math.round(vp.width*dpr);c.height=Math.round(vp.height*dpr);wrap.querySelector('.thumb-page').appendChild(c);await pg.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;}catch(_){}}
}
async function goToPage(n){
 if(!pdfState.doc)return;const doc=pdfState.doc;n=Math.min(Math.max(1,n),doc.numPages);pdfState.pageNum=n;updateIndicator();clearPdfError();
 let page;try{page=await doc.getPage(n);}catch(_){showPdfError('Could not render page '+n+'.');return;}
 const viewport=page.getViewport({scale:state.zoom*pdfState.baseScale}),dpr=devicePixelRatio||1;
 pdfCanvasEl.width=Math.round(viewport.width*dpr);pdfCanvasEl.height=Math.round(viewport.height*dpr);pdfCanvasEl.style.width=Math.round(viewport.width)+'px';pdfCanvasEl.style.height=Math.round(viewport.height)+'px';
 const cctx=pdfCanvasEl.getContext('2d');cctx.setTransform(dpr,0,0,dpr,0,0);if(pdfState.renderTask){try{pdfState.renderTask.cancel();}catch(_){}}
 const task=page.render({canvasContext:cctx,viewport});pdfState.renderTask=task;try{await task.promise;}catch(_){}if(pdfState.renderTask===task)pdfState.renderTask=null;
 await renderLinks(page,viewport);await renderThumbs(n);
 pdfViewportEl.scrollTop=pdfState.pendingScrollY?pdfState.pendingScrollY*state.zoom:0;pdfState.pendingScrollY=0;
}
function attachDoc(doc,name,page,zoomPct,offY){
 pdfState.doc=doc;pdfState.pageNum=1;
 doc.getPage(1).then(first=>{pdfState.baseScale=500/first.getViewport({scale:1}).width;state.zoom=Math.min(2,Math.max(.5,zoomPct/100));pdfState.pendingScrollY=offY;setFileName(name);pdfPageEl.classList.add('live');pdfLiveEl.classList.remove('hidden');document.getElementById('emptyPdf').classList.add('hidden');clearPdfError();setZoomLabel();goToPage(page);}).catch(()=>showPdfError('Could not open this PDF.'));
}
async function openPdfFromFile(file){
 if(!window.pdfjsLib){showPdfError('The PDF engine could not be loaded.');return;}
 try{clearPdfError();const doc=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;attachDoc(doc,file.name,1,100,0);}catch(_){showPdfError('Could not open that file. Is it a valid PDF?');}
}
async function openPdf(raw){
 const parsed=parsePdfUrl(raw);if(!/^https?:\/\//i.test(parsed.url)){showPdfError('Paste a valid HTTP or HTTPS PDF URL.');return;}
 if(!window.pdfjsLib){showPdfError('PDF.js could not be loaded.');return;}
 clearPdfError();showPdfError('Loading PDF…');
 try{const doc=await pdfjsLib.getDocument({url:'/proxy?url='+encodeURIComponent(parsed.url)}).promise;let name=parsed.url.split('/').pop().split('?')[0];try{name=decodeURIComponent(name);}catch(_){}attachDoc(doc,name||'document.pdf',parsed.page,parsed.zoomPct,parsed.offY);}
 catch(_){pdfState.doc=null;pdfLiveEl.classList.add('hidden');pdfPageEl.classList.remove('live');document.getElementById('emptyPdf').classList.remove('hidden');showPdfError('Could not fetch this PDF. Check the link and network connection.');}
}
thumbRailEl.addEventListener('click',e=>{const th=e.target.closest('.thumb');if(th&&pdfState.doc)goToPage(Number(th.dataset.page));});
const zoomLabel=document.getElementById('zoomLabel');
function setZoomLabel(){zoomLabel.textContent=Math.round(state.zoom*100)+'%';}
function setZoom(z){state.zoom=Math.min(2,Math.max(.5,Math.round(z*100)/100));setZoomLabel();if(pdfState.doc)goToPage(pdfState.pageNum);}
document.getElementById('zoomIn').addEventListener('click',()=>setZoom(state.zoom+.1));document.getElementById('zoomOut').addEventListener('click',()=>setZoom(state.zoom-.1));
document.querySelectorAll('.view-btn').forEach(b=>b.addEventListener('click',()=>document.querySelectorAll('.view-btn').forEach(x=>x.classList.toggle('active',x===b))));
document.getElementById('toggleRail').addEventListener('click',()=>document.body.classList.toggle('hide-rail'));
document.querySelector('.rail-collapse').addEventListener('click',()=>document.body.classList.toggle('hide-rail'));
document.getElementById('focusCanvas').addEventListener('click',()=>{document.body.classList.toggle('focus-canvas');fitCanvas();});
const openBar=document.getElementById('openBar'),pdfUrlInput=document.getElementById('pdfUrlInput');
function showOpenBar(){openBar.classList.toggle('hidden');if(!openBar.classList.contains('hidden'))pdfUrlInput.focus();}
document.getElementById('openBtn').addEventListener('click',showOpenBar);document.getElementById('emptyOpen').addEventListener('click',showOpenBar);
document.getElementById('closeOpenBar').addEventListener('click',()=>openBar.classList.add('hidden'));
function submitOpenBar(){const v=pdfUrlInput.value.trim();if(v)openPdf(v);}
document.getElementById('pdfUrlOpen').addEventListener('click',submitOpenBar);pdfUrlInput.addEventListener('keydown',e=>{if(e.key==='Enter')submitOpenBar();});
document.getElementById('openLocal').addEventListener('click',()=>document.getElementById('pdfFileInput').click());
document.getElementById('pdfFileInput').addEventListener('change',e=>{const f=e.target.files[0];if(f)openPdfFromFile(f);e.target.value='';});
const imageInput=document.getElementById('imageInput');document.getElementById('addImage').addEventListener('click',()=>imageInput.click());
imageInput.addEventListener('change',()=>{const f=imageInput.files[0];if(!f)return;const img=document.createElement('img');img.src=URL.createObjectURL(f);img.className='extra-img';img.addEventListener('load',()=>URL.revokeObjectURL(img.src));document.getElementById('extraLayer').appendChild(img);imageInput.value='';});
document.getElementById('addText').addEventListener('click',()=>{const el=document.createElement('div');el.className='extra-text';el.contentEditable='true';el.textContent='Type a note…';document.getElementById('extraLayer').appendChild(el);el.focus();const range=document.createRange();range.selectNodeContents(el);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);});
new ResizeObserver(fitCanvas).observe(canvas.parentElement);
if(window.pdfjsLib)pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
renderTabs();fitCanvas();setZoom(1);updateIndicator();

// Cross-application launch receiver: incoming URLs are consumed from localhost.
let lastLaunchId=0;
async function checkExternalLaunch(){try{const response=await fetch('/api/next-launch?after='+lastLaunchId,{cache:'no-store'});if(!response.ok)return;const item=await response.json();if(item&&item.id>lastLaunchId&&item.url){lastLaunchId=item.id;openBar.classList.add('hidden');openPdf(item.url);window.focus();}}catch(_){}}
checkExternalLaunch();setInterval(checkExternalLaunch,700);window.addEventListener('focus',checkExternalLaunch);
const params=new URLSearchParams(location.search),deepPdf=params.get('pdf');if(deepPdf)openPdf(deepPdf+(location.hash&&!deepPdf.includes('#')?location.hash:''));
