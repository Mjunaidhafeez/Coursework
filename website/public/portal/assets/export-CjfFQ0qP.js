const m=t=>String(t||"export").toLowerCase().replace(/[^a-z0-9-_]+/g,"-"),i=t=>`"${String(t??"").replace(/"/g,'""')}"`,C=(t,e,n)=>{const o=new Blob([e],{type:n}),r=URL.createObjectURL(o),a=document.createElement("a");a.href=r,a.download=t,document.body.appendChild(a),a.click(),document.body.removeChild(a),URL.revokeObjectURL(r)},h=t=>String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"),$=({rows:t,groups:e})=>e!=null&&e.length?e:[{label:"",rows:t||[]}],x=(t,e)=>{var n;return(n=t.banner)!=null&&n.length?t.banner:t.label?[{text:t.label,colspan:e}]:[]},S=t=>{const e=[];return t.forEach(n=>{const o=n.colspan||1;e.push(n.text??"");for(let r=1;r<o;r+=1)e.push("")}),e},R=({filePrefix:t,title:e,subtitle:n,headers:o,rows:r,groups:a})=>{const p=[];e&&p.push(i(e)),n&&p.push(i(n)),(e||n)&&p.push(""),p.push(o.map(i).join(",")),$({rows:r,groups:a}).forEach(c=>{const f=x(c,o.length);f.length&&p.push(S(f).map(i).join(",")),(c.rows||[]).forEach(l=>p.push(l.map(i).join(",")))}),C(`${m(t)}.csv`,p.join(`
`),"text/csv;charset=utf-8")},E=({kind:t,filePrefix:e,title:n,subtitle:o,headers:r,rows:a,groups:p,columns:c})=>{if(t==="pdf"){k({title:n,subtitle:o,headers:r,rows:a,groups:p,columns:c});return}R({filePrefix:e,title:n,subtitle:o,headers:r,rows:a,groups:p})},k=({title:t,headers:e,rows:n,subtitle:o,groups:r,columns:a})=>{const p=e.map((d,b)=>{var w;return`<th class="${(w=a==null?void 0:a[b])!=null&&w.wrap?"wrap":""}">${h(d)}</th>`}).join(""),c=a!=null&&a.length?`<colgroup>${a.map(d=>`<col style="${d!=null&&d.width?`width:${d.width}`:""}">`).join("")}</colgroup>`:"",f=$({rows:n,groups:r}).map(d=>{const b=x(d,e.length),w=b.length?`<tr class="group">${b.map(s=>`<td colspan="${s.colspan||1}" class="${s.wrap?"wrap":""}">${h(s.text??"")}</td>`).join("")}</tr>`:"",y=(d.rows||[]).map(s=>`<tr>${s.map((j,v)=>{var g;return`<td class="${(g=a==null?void 0:a[v])!=null&&g.wrap?"wrap":""}">${h(j??"-")}</td>`}).join("")}</tr>`).join("");return w+y}).join(""),l=window.open("","_blank","width=1200,height=820");l&&(l.document.write(`
    <html>
      <head>
        <title>${h(t||"Export")}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 14px; }
          h2 { margin: 0 0 8px; }
          .meta { margin: 0 0 12px; color: #334155; font-size: 13px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; table-layout: auto; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; white-space: nowrap; }
          th.wrap, td.wrap { white-space: normal; }
          th { background: #eff6ff; }
          tr.group td { background: #e2e8f0; font-weight: 700; white-space: normal; }
        </style>
      </head>
      <body>
        ${t?`<h2>${h(t)}</h2>`:""}
        ${o?`<p class="meta">${h(o)}</p>`:""}
        <table>
          ${c}
          <thead><tr>${p}</tr></thead>
          <tbody>${f}</tbody>
        </table>
      </body>
    </html>
  `),l.document.close(),l.focus(),l.print())};export{E as e};
