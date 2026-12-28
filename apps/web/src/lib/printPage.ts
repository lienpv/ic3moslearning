export function printPage(title:string):void{
 const source=document.querySelector('[data-print-area]');
 const printWindow=window.open('', '_blank');
 if(!printWindow){
  window.alert('Trình duyệt đang chặn cửa sổ in, hãy cho phép rồi thử lại');
  return;
 }
 const styles=Array.from(document.querySelectorAll('style,link[rel="stylesheet"]')).map(node=>node.outerHTML).join('');
 printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${styles}</head><body><main class="print-report">${source?.outerHTML||''}</main></body></html>`);
 printWindow.document.close();
 printWindow.focus();
 const run=()=>printWindow.print();
 if(printWindow.document.readyState==='complete')setTimeout(run,50);
 else printWindow.onload=run;
}
