export function wireGtaTitleNumber(sourceCode){
 const before=' return [...new Set(posterNumberKeys(text).filter(n=>!supported.has(n)))];';
 const after=` // A numeral in this verified series title is part of the name, not a new figure.
 let checked=String(text??"");
 if(/\\bGTA\\s+VI\\b/u.test(String(source??"").normalize("NFKC"))){
  checked=checked.replace(/(?:\\bGTA|جی[‌ ]?تی[‌ ]?ای)[‌ ]+[6۶٦](?![\\d۰-۹٠-٩.,٫٬])/giu,"GTA VI");
 }
 return [...new Set(posterNumberKeys(checked).filter(n=>!supported.has(n)))];`;
 if(sourceCode.split(before).length!==2)throw Error("poster_number_anchor_changed");
 return sourceCode.replace(before,after);
}