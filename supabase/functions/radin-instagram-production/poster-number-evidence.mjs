const ascii = source=>String(source??"").normalize("NFKC").replace(/[۰-۹٠-٩]/gu,c=>String("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩".indexOf(c)%10));
const isGrouped = s=>/^\d{1,3}(?:,\d{3})+$/u.test(s);
export function posterNumberKeys(source) {
  const full=ascii(source);
  return Array.from(full.matchAll(/\d+(?:(?:[.,٫٬])\d+)*/gu),m=>{
    const token=m[0].replace(/٬/gu,"").replace(/٫/gu,".");
    // Arabic thousand separators are explicit. Single Western commas can be
    // decimal commas; only remove a single one when grouping is corroborated.
    const left=full.slice(Math.max(0,m.index-11),m.index),right=full.slice(m.index+m[0].length,m.index+m[0].length+12);
    const unitKnown=/(?:\$|\b(?:USD|US\$))\s*$/iu.test(left)||/^\s*(?:USD\b|US dollars?\b|U\.S\. dollars?\b)/iu.test(right);
    if(isGrouped(token)&&(unitKnown||(token.match(/,/gu)??[]).length>1))return token.replace(/,/gu,"");
    if(/^\d{1,3}(?:,\d{3})+\.\d+$/u.test(token))return token.replace(/,/gu,"");
    return token;
  });
}
export function unsupportedPosterNumberKeys(source, text) {
 const supported=new Set(posterNumberKeys(source));
 return [...new Set(posterNumberKeys(text).filter(n=>!supported.has(n)))];
}
