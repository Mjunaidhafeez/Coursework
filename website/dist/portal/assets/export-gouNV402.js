const j=e=>String(e||"export").toLowerCase().replace(/[^a-z0-9-_]+/g,"-"),c=e=>`"${String(e??"").replace(/"/g,'""')}"`,v=(e,a,r)=>{const d=new Blob([a],{type:r}),n=URL.createObjectURL(d),t=document.createElement("a");t.href=n,t.download=e,document.body.appendChild(t),t.click(),document.body.removeChild(t),URL.revokeObjectURL(n)},h=e=>String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"),g=({rows:e,groups:a})=>a!=null&&a.length?a:[{label:"",rows:e||[]}],S=({filePrefix:e,title:a,subtitle:r,headers:d,rows:n,groups:t})=>{const o=[];a&&o.push(c(a)),r&&o.push(c(r)),(a||r)&&o.push(""),o.push(d.map(c).join(",")),g({rows:n,groups:t}).forEach(l=>{l.label&&o.push(c(l.label)),(l.rows||[]).forEach(b=>o.push(b.map(c).join(",")))}),v(`${j(e)}.csv`,o.join(`
`),"text/csv;charset=utf-8")},k=({kind:e,filePrefix:a,title:r,subtitle:d,headers:n,rows:t,groups:o,columns:l})=>{if(e==="pdf"){R({title:r,subtitle:d,headers:n,rows:t,groups:o,columns:l});return}S({filePrefix:a,title:r,subtitle:d,headers:n,rows:t,groups:o})},R=({title:e,headers:a,rows:r,subtitle:d,groups:n,columns:t})=>{const o=a.map((p,f)=>{var s;return`<th class="${(s=t==null?void 0:t[f])!=null&&s.wrap?"wrap":""}">${h(p)}</th>`}).join(""),l=t!=null&&t.length?`<colgroup>${t.map(p=>`<col style="${p!=null&&p.width?`width:${p.width}`:""}">`).join("")}</colgroup>`:"",b=g({rows:r,groups:n}).map(p=>{const f=p.label?`<tr class="group"><td colspan="${a.length}">${h(p.label)}</td></tr>`:"",s=(p.rows||[]).map($=>`<tr>${$.map((x,y)=>{var w;return`<td class="${(w=t==null?void 0:t[y])!=null&&w.wrap?"wrap":""}">${h(x??"-")}</td>`}).join("")}</tr>`).join("");return f+s}).join(""),i=window.open("","_blank","width=1200,height=820");i&&(i.document.write(`
    <html>
      <head>
        <title>${h(e||"Export")}</title>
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
        ${e?`<h2>${h(e)}</h2>`:""}
        ${d?`<p class="meta">${h(d)}</p>`:""}
        <table>
          ${l}
          <thead><tr>${o}</tr></thead>
          <tbody>${b}</tbody>
        </table>
      </body>
    </html>
  `),i.document.close(),i.focus(),i.print())};export{k as e};
