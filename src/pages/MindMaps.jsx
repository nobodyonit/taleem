import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LIB, LIB_BY_ID } from '../data/library.js';
import { MM_PALETTES, genMapNodes, layoutRadial } from '../engines/mindmap.js';
import { clamp, cls, dayKey, download, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, PageHead, Slider, useApp, useRows } from '../ui/primitives.jsx';

/* ================= MIND MAPS PAGE ================= */
function MindMapsPage(){
  const{toast}=useApp();
  const maps=useRows('mind_maps');
  const[topicId,setTopicId]=useState('ds-bigo');const[depth,setDepth]=useState(2);const[spacing,setSpacing]=useState(110);const[size,setSize]=useState(160);
  const[palette,setPalette]=useState('Nebula');const[grid,setGrid]=useState(true);
  const[nodes,setNodes]=useState(()=>layoutRadial(genMapNodes(LIB_BY_ID['ds-bigo'],2),110));
  const[view,setView]=useState({x:0,y:0,k:0.8});const[mapId,setMapId]=useState(null);const[mapName,setMapName]=useState('Big-O overview');
  const[dirty,setDirty]=useState(false);const[exportOpen,setExportOpen]=useState(false);
  const canvasRef=useRef(null);const dragRef=useRef(null);const pointersRef=useRef(new Map());const pinchRef=useRef(null);const viewRef=useRef(view);
  viewRef.current=view;
  const colors=MM_PALETTES[palette];
  const nodeColor=(n)=>{if(n.depth===0)return colors[0];const branch=(()=>{let cur=n;while(cur.depth>1)cur=nodes.find(x=>x.id===cur.parent)||cur;return cur;})();
    const bi=nodes.filter(x=>x.depth===1).findIndex(x=>x.id===branch.id);return colors[(bi<0?0:bi)%colors.length];};
  const visible=useMemo(()=>{const hidden=new Set();
    const hideChildren=(id)=>{nodes.filter(n=>n.parent===id).forEach(k=>{hidden.add(k.id);hideChildren(k.id);});};
    nodes.filter(n=>n.collapsed).forEach(n=>hideChildren(n.id));
    return nodes.filter(n=>!hidden.has(n.id));},[nodes]);
  const fit=useCallback((ns)=>{const el=canvasRef.current;if(!el)return;const list=ns||visible;
    if(!list.length)return;const w=size*1.1,h=size*0.42;
    const xs=list.map(n=>n.x),ys=list.map(n=>n.y);
    const minX=Math.min(...xs)-w/2,maxX=Math.max(...xs)+w/2,minY=Math.min(...ys)-h/2,maxY=Math.max(...ys)+h/2;
    const bw=maxX-minX,bh=maxY-minY;const rect=el.getBoundingClientRect();
    const k=clamp(Math.min(rect.width/(bw+60),rect.height/(bh+60)),0.2,1.4);
    setView({k,x:rect.width/2-(minX+bw/2)*k,y:rect.height/2-(minY+bh/2)*k});},[visible,size]);
  useEffect(()=>{const t=setTimeout(()=>fit(),80);return()=>clearTimeout(t);},[]);
  useEffect(()=>{const el=canvasRef.current;if(!el)return;
    const onWheel=(e)=>{e.preventDefault();const rect=el.getBoundingClientRect();const mx=e.clientX-rect.left,my=e.clientY-rect.top;
      setView(v=>{const k=clamp(v.k*Math.exp(-e.deltaY*0.0012),0.15,2.6);const f=k/v.k;return{k,x:mx-(mx-v.x)*f,y:my-(my-v.y)*f};});};
    el.addEventListener('wheel',onWheel,{passive:false});return()=>el.removeEventListener('wheel',onWheel);},[]);
  const generate=(tid,d)=>{const t=LIB_BY_ID[tid||topicId];const ns=layoutRadial(genMapNodes(t,d||depth),spacing);
    setNodes(ns);setMapId(null);setMapName(t.name+' map');setDirty(true);setTimeout(()=>fit(ns),60);};
  const randomTopic=()=>{const t=LIB[Math.floor(Math.random()*LIB.length)];setTopicId(t.id);generate(t.id);toast('Generated: '+t.name,'info');};
  const relayout=()=>{const ns=layoutRadial(nodes.map(n=>({...n,collapsed:false})),spacing);setNodes(ns);setDirty(true);setTimeout(()=>fit(ns),60);};
  const setCollapsedAll=(val)=>{setNodes(ns=>ns.map(n=>n.depth>=1&&nodes.some(k=>k.parent===n.id)?{...n,collapsed:val}:n));setDirty(true);};
  const toggleCollapse=(id)=>{setNodes(ns=>ns.map(n=>n.id===id?{...n,collapsed:!n.collapsed}:n));setDirty(true);};
  const onPointerDownCanvas=(e)=>{
    pointersRef.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointersRef.current.size===2){const pts=[...pointersRef.current.values()];pinchRef.current={d:Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y),k:viewRef.current.k};dragRef.current=null;return;}
    if(e.target===canvasRef.current||e.target.dataset.bg){dragRef.current={type:'pan',sx:e.clientX,sy:e.clientY,vx:viewRef.current.x,vy:viewRef.current.y};canvasRef.current.setPointerCapture(e.pointerId);}
  };
  const onPointerDownNode=(e,n)=>{e.stopPropagation();
    pointersRef.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
    dragRef.current={type:'node',id:n.id,sx:e.clientX,sy:e.clientY,nx:n.x,ny:n.y};
    e.currentTarget.setPointerCapture(e.pointerId);};
  const onPointerMove=(e)=>{
    if(pointersRef.current.has(e.pointerId))pointersRef.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinchRef.current&&pointersRef.current.size===2){const pts=[...pointersRef.current.values()];const d=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
      const k=clamp(pinchRef.current.k*(d/pinchRef.current.d),0.15,2.6);const el=canvasRef.current.getBoundingClientRect();
      const cx=(pts[0].x+pts[1].x)/2-el.left,cy=(pts[0].y+pts[1].y)/2-el.top;
      setView(v=>{const f=k/v.k;return{k,x:cx-(cx-v.x)*f,y:cy-(cy-v.y)*f};});return;}
    const d=dragRef.current;if(!d)return;
    if(d.type==='pan')setView(v=>({...v,x:d.vx+(e.clientX-d.sx),y:d.vy+(e.clientY-d.sy)}));
    else{const k=viewRef.current.k;setNodes(ns=>ns.map(n=>n.id===d.id?{...n,x:d.nx+(e.clientX-d.sx)/k,y:d.ny+(e.clientY-d.sy)/k}:n));setDirty(true);}
  };
  const onPointerUp=(e)=>{pointersRef.current.delete(e.pointerId);if(pointersRef.current.size<2)pinchRef.current=null;dragRef.current=null;};
  const zoomBy=(f)=>{const el=canvasRef.current.getBoundingClientRect();const cx=el.width/2,cy=el.height/2;
    setView(v=>{const k=clamp(v.k*f,0.15,2.6);const r=k/v.k;return{k,x:cx-(cx-v.x)*r,y:cy-(cy-v.y)*r};});};
  const save=()=>{const settings={depth,spacing,size,palette,grid};
    if(mapId){store.update('mind_maps',mapId,{name:mapName,nodes,settings,topic_id:topicId});toast('Mind map saved — layout included.','success');}
    else{const row=store.insert('mind_maps',{name:mapName,topic_id:topicId,nodes,settings});setMapId(row.id);toast('Mind map saved to your workspace.','success');}
    setDirty(false);store.insert('study_activity',{type:'mindmap',title:'Saved mind map: '+mapName,minutes:2,day:dayKey(new Date()),meta:{}});};
  const openMap=(m)=>{setMapId(m.id);setMapName(m.name);setTopicId(m.topic_id||'ds-bigo');setNodes(m.nodes);
    setDepth(m.settings.depth);setSpacing(m.settings.spacing);setSize(m.settings.size);setPalette(m.settings.palette);setGrid(m.settings.grid);
    setDirty(false);setTimeout(()=>fit(m.nodes),60);toast('Opened “'+m.name+'” — layout restored.','info');};
  const delMap=(m)=>{store.removeRows('mind_maps',[m.id]);if(mapId===m.id)setMapId(null);
    toast('Mind map deleted.','info',{label:'Undo',fn:()=>store.restore([{t:'mind_maps',rows:[m]}])});};
  const wrapText=(ctx,text,maxW)=>{const words=text.split(' ');const lines=[];let line='';
    words.forEach(w=>{const test=line?line+' '+w:w;if(ctx.measureText(test).width>maxW&&line){lines.push(line);line=w;}else line=test;});
    if(line)lines.push(line);return lines.slice(0,4);};
  const geometry=()=>{const w=size*1.05,h=size*0.4;return visible.map(n=>({...n,w:n.depth===0?w*1.15:w,h:n.depth===0?h*1.1:h,color:nodeColor(n)}));};
  const exportPNG=()=>{
    const gs=geometry();const pad=60;
    const minX=Math.min(...gs.map(n=>n.x-n.w/2))-pad,maxX=Math.max(...gs.map(n=>n.x+n.w/2))+pad;
    const minY=Math.min(...gs.map(n=>n.y-n.h/2))-pad,maxY=Math.max(...gs.map(n=>n.y+n.h/2))+pad;
    const scale=2;const cv=document.createElement('canvas');cv.width=(maxX-minX)*scale;cv.height=(maxY-minY)*scale;
    const ctx=cv.getContext('2d');ctx.scale(scale,scale);ctx.translate(-minX,-minY);
    const dark=document.documentElement.getAttribute('data-theme')!=='light';
    ctx.fillStyle=dark?'#0C1413':'#F6F4EE';ctx.fillRect(minX,minY,maxX-minX,maxY-minY);
    gs.forEach(n=>{const p=gs.find(x=>x.id===n.parent);if(!p)return;
      ctx.strokeStyle=hexA(n.color,0.55);ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(p.x,p.y);
      ctx.bezierCurveTo((p.x+n.x)/2,p.y,(p.x+n.x)/2,n.y,n.x,n.y);ctx.stroke();});
    gs.forEach(n=>{const r=12;ctx.fillStyle=dark?'#17231F':'#FFFFFF';ctx.strokeStyle=n.color;ctx.lineWidth=n.depth===0?3:1.8;
      ctx.beginPath();ctx.roundRect(n.x-n.w/2,n.y-n.h/2,n.w,n.h,r);ctx.fill();ctx.stroke();
      ctx.fillStyle=n.depth===0?n.color:(dark?'#E8F1EE':'#17211F');ctx.font=(n.depth===0?'700 ':'600 ')+(n.depth===0?15:12)+'px Inter,sans-serif';
      const lines=wrapText(ctx,n.label,n.w-20);const lh=15;const ty=n.y-(lines.length-1)*lh/2+4;
      ctx.textAlign='center';lines.forEach((l,i)=>ctx.fillText(l,n.x,ty+i*lh));});
    cv.toBlob(b=>{download(mapName.replace(/\s+/g,'-').toLowerCase()+'.png',b,'image/png');toast('PNG exported.','success');});
    setExportOpen(false);};
  const exportSVG=()=>{
    const gs=geometry();const pad=60;
    const minX=Math.min(...gs.map(n=>n.x-n.w/2))-pad,maxX=Math.max(...gs.map(n=>n.x+n.w/2))+pad;
    const minY=Math.min(...gs.map(n=>n.y-n.h/2))-pad,maxY=Math.max(...gs.map(n=>n.y+n.h/2))+pad;
    const dark=document.documentElement.getAttribute('data-theme')!=='light';
    let svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${maxX-minX} ${maxY-minY}" font-family="Inter,sans-serif"><rect x="${minX}" y="${minY}" width="${maxX-minX}" height="${maxY-minY}" fill="${dark?'#0C1413':'#F6F4EE'}"/>`;
    gs.forEach(n=>{const p=gs.find(x=>x.id===n.parent);if(!p)return;
      svg+=`<path d="M${p.x},${p.y} C${(p.x+n.x)/2},${p.y} ${(p.x+n.x)/2},${n.y} ${n.x},${n.y}" stroke="${hexA(n.color,0.55)}" stroke-width="2" fill="none"/>`;});
    gs.forEach(n=>{svg+=`<rect x="${n.x-n.w/2}" y="${n.y-n.h/2}" width="${n.w}" height="${n.h}" rx="12" fill="${dark?'#17231F':'#FFFFFF'}" stroke="${n.color}" stroke-width="${n.depth===0?3:1.8}"/>`;
      const words=n.label.split(' ');const lines=[];let line='';const maxChars=Math.floor(n.w/7);
      words.forEach(w=>{if((line+' '+w).trim().length>maxChars&&line){lines.push(line);line=w;}else line=(line+' '+w).trim();});
      if(line)lines.push(line);const use=lines.slice(0,4);const lh=15;const ty=n.y-(use.length-1)*lh/2+4;
      use.forEach((l,i)=>{svg+=`<text x="${n.x}" y="${ty+i*lh}" text-anchor="middle" font-size="${n.depth===0?15:12}" font-weight="${n.depth===0?700:600}" fill="${n.depth===0?n.color:(dark?'#E8F1EE':'#17211F')}">${l.replace(/&/g,'&amp;').replace(/</g,'&lt;')}</text>`;});});
    svg+='</svg>';download(mapName.replace(/\s+/g,'-').toLowerCase()+'.svg',svg,'image/svg+xml');toast('SVG exported.','success');setExportOpen(false);};
  const gs=geometry();
  const TBtn=({icon,label,onClick,active})=><button onClick={onClick} title={label} aria-label={label} className={cls('flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-all focus-ring whitespace-nowrap',active?'border-violet bg-violet/15 text-violet':'border-line text-mut hover:text-ink hover:border-line2')}><Icon name={icon} size={13}/><span className="hidden xl:inline">{label}</span></button>;
  return <div>
    <PageHead title="Mind Maps" sub="Drag nodes · scroll to zoom · drag canvas to pan · positions save to your workspace"/>
    <div className="card p-3 mb-3">
      <div className="flex flex-wrap items-center gap-2">
        <select className="inp !w-auto !py-1.5 !text-xs min-w-[150px]" value={topicId} onChange={e=>setTopicId(e.target.value)} aria-label="Topic">{LIB.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <Btn size="sm" variant="p" icon="sparkles" onClick={()=>generate()}>Generate</Btn>
        <Btn size="sm" variant="s" icon="shuffle" onClick={randomTopic}>Random</Btn>
        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-mut">Depth
          <select className="inp !w-auto !py-1.5 !text-xs" value={depth} onChange={e=>{const d=parseInt(e.target.value);setDepth(d);generate(topicId,d);}} aria-label="Depth"><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label>
        <Slider label="Spacing" value={spacing} min={70} max={190} onChange={v=>{setSpacing(v);const ns=layoutRadial(nodes,v);setNodes(ns);setDirty(true);}} fmt={v=>v} className="w-36"/>
        <Slider label="Node size" value={size} min={120} max={230} onChange={v=>{setSize(v);setDirty(true);}} fmt={v=>v} className="w-36"/>
        <select className="inp !w-auto !py-1.5 !text-xs" value={palette} onChange={e=>{setPalette(e.target.value);setDirty(true);}} aria-label="Palette">{Object.keys(MM_PALETTES).map(p=><option key={p}>{p}</option>)}</select>
        <TBtn icon="grid" label="Grid" active={grid} onClick={()=>{setGrid(g=>!g);setDirty(true);}}/>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-line overflow-x-auto">
        <TBtn icon="zoomOut" label="Zoom out" onClick={()=>zoomBy(1/1.25)}/>
        <span className="text-[10px] font-mono text-mut w-10 text-center">{Math.round(view.k*100)}%</span>
        <TBtn icon="zoomIn" label="Zoom in" onClick={()=>zoomBy(1.25)}/>
        <TBtn icon="maximize" label="Fit" onClick={()=>fit()}/>
        <TBtn icon="chevD" label="Expand all" onClick={()=>setCollapsedAll(false)}/>
        <TBtn icon="chevR" label="Collapse all" onClick={()=>setCollapsedAll(true)}/>
        <TBtn icon="rotate" label="Reset layout" onClick={relayout}/>
        <div className="flex-1"/>
        <div className="relative">
          <TBtn icon="save" label={dirty?'Save •':'Saved'} active={dirty} onClick={save}/>
          {dirty&&<span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber pulse-dot"/>}
        </div>
        <div className="relative">
          <TBtn icon="download" label="Export" onClick={()=>setExportOpen(o=>!o)}/>
          {exportOpen&&<div className="absolute right-0 top-full mt-1.5 card p-1.5 pop-in z-30 w-36">
            <button className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold hover:bg-surface2 flex items-center gap-2" onClick={exportPNG}><Icon name="file" size={12}/>PNG image</button>
            <button className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold hover:bg-surface2 flex items-center gap-2" onClick={exportSVG}><Icon name="code" size={12}/>SVG vector</button></div>}
        </div>
      </div>
    </div>
    <div ref={canvasRef} data-bg="1" onPointerDown={onPointerDownCanvas} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      className={cls('relative rounded-[1.1rem] border border-line overflow-hidden h-[52dvh] min-h-[340px] select-none',grid&&'mm-grid')}
      style={{background:'var(--surface)',touchAction:'none',cursor:dragRef.current?.type==='pan'?'grabbing':'grab'}}>
      <div className="absolute" style={{transform:`translate(${view.x}px,${view.y}px) scale(${view.k})`,transformOrigin:'0 0'}}>
        <svg className="absolute overflow-visible pointer-events-none" width="1" height="1">
          {gs.map(n=>{const p=gs.find(x=>x.id===n.parent);if(!p)return null;
            return <path key={n.id} d={`M${p.x},${p.y} C${(p.x+n.x)/2},${p.y} ${(p.x+n.x)/2},${n.y} ${n.x},${n.y}`} stroke={hexA(n.color,0.55)} strokeWidth={2/view.k} fill="none"/>;})}
        </svg>
        {gs.map(n=>{const hasKids=nodes.some(k=>k.parent===n.id);
          return <div key={n.id} onPointerDown={e=>onPointerDownNode(e,n)}
            className="mm-node absolute rounded-xl border flex items-center justify-center text-center px-2 cursor-grab active:cursor-grabbing"
            style={{left:n.x-n.w/2,top:n.y-n.h/2,width:n.w,height:n.h,background:n.depth===0?hexA(n.color,0.2):'var(--surface2)',borderColor:n.color,borderWidth:n.depth===0?2.5:1.5,boxShadow:n.depth===0?'0 0 24px -6px '+hexA(n.color,0.7):'var(--shadow)'}}>
            <span className={cls('leading-tight',n.depth===0?'font-display font-bold':'font-medium')} style={{fontSize:n.depth===0?size*0.085:size*0.068,color:n.depth===0?n.color:'var(--text)'}}>{n.label}</span>
            {hasKids&&<button onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();toggleCollapse(n.id);}} aria-label={n.collapsed?'Expand branch':'Collapse branch'}
              className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full border flex items-center justify-center text-[9px]"
              style={{background:'var(--surface)',borderColor:n.color,color:n.color}}><Icon name={n.collapsed?'plus':'minus'} size={10}/></button>}
          </div>;})}
      </div>
      <div className="absolute bottom-2.5 left-3 text-[10px] text-mut pointer-events-none flex items-center gap-2"><Icon name="pointer" size={11}/>{visible.length}/{nodes.length} nodes · pinch or scroll to zoom</div>
    </div>
    <div className="mt-4">
      <h3 className="font-display font-semibold text-sm mb-2 flex items-center gap-2"><Icon name="folder" size={15} className="text-violet"/>Saved maps</h3>
      {maps.length===0?<p className="text-sm text-mut">Nothing saved yet — generate a map and hit Save; node positions persist to your workspace.</p>
      :<div className="flex gap-2 flex-wrap">{maps.map(m=><span key={m.id} className={cls('inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-xl border text-xs font-semibold',mapId===m.id?'border-violet bg-violet/10':'border-line bg-surface2')}>
        <button className="hover:text-violet flex items-center gap-1.5" onClick={()=>openMap(m)}><Icon name="network" size={12}/>{m.name}<span className="text-[9px] text-mut font-normal">{m.nodes.length} nodes</span></button>
        <button className="text-mut hover:text-coral p-1" aria-label="Delete map" onClick={()=>delMap(m)}><Icon name="trash" size={11}/></button></span>)}</div>}
    </div>
  </div>;
}

export { MindMapsPage };
