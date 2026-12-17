/* ================= MIND MAP GENERATOR ================= */
const MM_PALETTES={Nebula:['#0D8576','#F4A62A','#E85D75','#4C9EEB'],Aurora:['#34C77B','#A3D139','#F4A62A','#4C9EEB'],Ember:['#E9B949','#EF5350','#E85D75','#0D8576'],Orchid:['#E85D75','#0D8576','#4C9EEB','#34C77B']};
function genMapNodes(topic,depth){
  const nodes=[{id:'n0',label:topic.name,parent:null,depth:0}];let c=1;
  const push=(label,parent,d)=>{const id='n'+(c++);nodes.push({id,label,parent,depth:d});return id;};
  const branches=[
    {label:'Key ideas',kids:topic.points.map(p=>({label:p.h,subs:depth>=3?[{label:p.d}]:[]}))},
    {label:'Worked example',kids:[{label:topic.example.title,subs:depth>=3?topic.example.steps.slice(0,3).map(s=>({label:s.replace(/#.*$/,'').trim()})).filter(Boolean):[]}]},
    {label:'Real-world use',kids:[{label:topic.world.length>90?topic.world.slice(0,87)+'…':topic.world,subs:[]}]},
    {label:'Common mistake',kids:[{label:topic.mistake.wrong.length>90?topic.mistake.wrong.slice(0,87)+'…':topic.mistake.wrong,subs:depth>=3?[{label:'Fix: '+topic.mistake.fix}]:[]}]},
  ];
  branches.forEach(b=>{const bid=push(b.label,'n0',1);
    if(depth>=2)b.kids.forEach(k=>{const kid=push(k.label,bid,2);(k.subs||[]).forEach(s=>push(s.label.length>110?s.label.slice(0,107)+'…':s.label,kid,3));});});
  return nodes;
}
function layoutRadial(nodes,spacing){
  const pos={};pos['n0']={x:0,y:0};
  const branches=nodes.filter(n=>n.depth===1);
  branches.forEach((b,i)=>{
    const ang=-Math.PI/2+i*(2*Math.PI/branches.length);
    const R1=spacing*2.1;pos[b.id]={x:Math.cos(ang)*R1,y:Math.sin(ang)*R1,ang};
    const kids=nodes.filter(n=>n.parent===b.id);
    const spread=Math.min(1.5,kids.length*0.42);
    kids.forEach((k,j)=>{
      const ka=ang+(kids.length===1?0:(j/(kids.length-1)-0.5)*spread);
      const R2=R1+spacing*1.7;pos[k.id]={x:Math.cos(ka)*R2,y:Math.sin(ka)*R2,ang:ka};
      const subs=nodes.filter(n=>n.parent===k.id);
      subs.forEach((s,m)=>{const sa=ka+(subs.length===1?0:(m/(subs.length-1)-0.5)*0.7);const R3=R2+spacing*1.55;pos[s.id]={x:Math.cos(sa)*R3,y:Math.sin(sa)*R3};});
    });
  });
  return nodes.map(n=>({...n,x:pos[n.id].x,y:pos[n.id].y,collapsed:false}));
}

export { MM_PALETTES, genMapNodes, layoutRadial };
