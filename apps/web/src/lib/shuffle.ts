export function shuffleWithSeed<T>(items:readonly T[],seed:number):T[]{
 let state=seed|0;const random=()=>{let v=state+=0x6D2B79F5;v=Math.imul(v^(v>>>15),v|1);v^=v+Math.imul(v^(v>>>7),v|61);return ((v^(v>>>14))>>>0)/4294967296;};
 const copy=[...items];for(let i=copy.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}return copy;
}
