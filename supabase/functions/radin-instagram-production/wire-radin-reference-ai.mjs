export function wirePrivateImagePilotProduction(original,{preset,adapter,router}){
 let s=original;
 const one=(a,b)=>{if(s.split(a).length!==2)throw Error("production_anchor_changed");s=s.replace(a,b);};
 const bare=t=>t.replace(/^import .*;\n/gm,"").replace(/^export /gm,"");
 const body="const radinImagePilot=(()=>{\n"+bare(preset)+"\n"+bare(adapter)+"\n"+router+"\nreturn radinImagePilot;\n})();";
 const anchor="Deno.serve(async (req) => {";
 one(anchor,()=>body+"\n"+anchor);
 one('"approved_artwork", "story_package"].includes(body.action)', '"approved_artwork", "story_package", "ai_art_quote", "ai_art_run", "ai_art_revise_quote"].includes(body.action)');
 const gate='  if (body.action === "story_package") {';
 one(gate,`  if (body.action === "ai_art_quote" || body.action === "ai_art_run" || body.action === "ai_art_revise_quote") {
    if(!paired||cronMode||!owners.includes(String(body.actor)))return json({error:"owner_required"},403);
    try{return json(await radinImagePilot({db,body,apiKey:Deno.env.get("OPENAI_API_KEY")||"",botToken:Deno.env.get("BOT_TOKEN")||""}));}
    catch(e){return json({error:/^[a-z0-9_]+$/.test(e?.message||"")?e.message:"image_pilot_unavailable"},409);}
  }
`+gate);
 one('approved_in: "ChatGPT", previous_job:', 'approved_in: receipt.delivery_origin==="prompt_image_pilot"?"telegram_owner_image_consent":"ChatGPT", previous_job:');
 one('...(final&&storyReady?', `...(final&&job.provider_receipt?.manual_artwork?.delivery_origin==="prompt_image_pilot"?[[{text:'✏️ بازطراحی تصویر و نوشته',callback_data:'igp:ai_edit:'+job.id}]]:[]),\n  ...(final&&storyReady?`);
 return s;
}
