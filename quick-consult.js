import { products } from './products.js';
import { displayImage, productPath } from './catalog-utils.js';
import { boutique, money } from './order-data.js';
const intents={availability:['¿Está disponible?','Quisiera confirmar si este vestido está disponible.'],fit:['Asesoría de medidas','Quisiera asesoría para saber si este vestido se ajusta a mis medidas.'],visit:['Verlo en tienda','Quisiera ver este vestido en la boutique. ¿Podrían confirmar disponibilidad para una visita?'],lima:['Envío a Lima','Me interesa este vestido con envío a Lima. Quisiera confirmar disponibilidad y costo de envío.'],province:['Envío a provincia','Me interesa este vestido con envío a provincia. Quisiera confirmar disponibilidad, costo y plazo de entrega.']};
const dialog=document.createElement('dialog');
dialog.id='order-dialog';dialog.className='order-dialog quick-consult';dialog.setAttribute('aria-labelledby','order-title');
dialog.innerHTML=`<button type="button" class="order-close" aria-label="Cerrar consulta">×</button><header class="order-heading"><p class="eyebrow">Xiliana Boutique · Te asesoramos</p><h2 id="order-title">¿Te enamoró este vestido?</h2><p>Elige qué necesitas y te preparamos el mensaje. Puedes conversar con nosotras sin completar tus datos.</p></header><div class="consult-product"><img id="order-photo" alt=""/><div><p id="order-category" class="eyebrow"></p><h3 id="order-product-name"></h3><strong id="consult-price"></strong><p id="consult-code" class="product-code"></p><div id="consult-variants" class="consult-variants" hidden></div><p class="order-hint">Disponibilidad y medidas por confirmar con la boutique.</p></div></div><form id="order-form"><fieldset><legend>¿Cómo te ayudamos?</legend><div class="consult-options">${Object.entries(intents).map(([key,[label]])=>`<label><input type="radio" name="intent" value="${key}" ${key==='availability'?'checked':''}/><span>${label}</span></label>`).join('')}</div></fieldset><div data-consult-city hidden><label>¿En qué distrito o ciudad estás? <span class="optional">(opcional)</span><input name="city" maxlength="100" autocomplete="address-level2" placeholder="Ej. Miraflores o Arequipa"/></label></div><div data-consult-visit hidden><p>${boutique.address}</p><p>${boutique.hours}</p><p class="order-hint">Consulta si el vestido está en tienda antes de ir. Coordinamos el día y la hora por WhatsApp.</p></div><p data-consult-fit hidden class="order-hint">Te ayudamos con las medidas y posibles ajustes. Puedes enviarlas directamente en el chat.</p><details class="consult-extra"><summary>Añadir una pregunta <span class="optional">(opcional)</span></summary><label>Tu pregunta<textarea name="notes" rows="2" maxlength="400" placeholder="Cuéntanos qué te gustaría saber"></textarea></label></details><details class="consult-message"><summary>Ver el mensaje preparado</summary><pre id="order-message" aria-live="polite"></pre></details><div class="consult-actions"><a id="order-whatsapp" class="button button-dark" target="_blank" rel="noopener noreferrer">Consultar por WhatsApp ↗</a><p class="order-hint">Se abrirá el chat del 930 527 248. Tú decides cuándo enviar el mensaje.</p></div></form>`;
document.body.append(dialog);
dialog.querySelector('[data-consult-visit]').insertAdjacentHTML('beforeend','<label>Día y horario que prefieres <span class="optional">(opcional)</span><input name="visitPreference" maxlength="120" placeholder="Ej. martes por la tarde"/></label>');
dialog.querySelector('[data-consult-city]').insertAdjacentHTML('beforeend',`<p data-province-price class="order-hint" hidden>Envío a provincia: ${money(boutique.provinceShipping)} de referencia. Confirma el plazo y el importe final con la boutique.</p>`);
const measurements=[
 ['bust','Busto','La parte más amplia del pecho.'],
 ['waist','Cintura','La parte más estrecha del torso.'],
 ['hips','Cadera','La parte más amplia de la cadera.']
];
// Estructura de la referencia visual; añadir centímetros solo tras confirmarlos con la boutique.
const sizeGuide={
 sizes:['Estándar'],
 rows:[
  {label:'Contorno de pecho',values:[null]},
  {label:'Contorno de cintura',values:[null]},
  {label:'Contorno de cadera',values:[null]}
 ]
};
dialog.querySelector('.consult-extra').insertAdjacentHTML('beforebegin',`
 <section class="consult-sizing" hidden>
  <h3 class="size-guide-title">Guía de tallas <span>(cm)</span></h3>
  <div class="size-chart-scroll" role="region" aria-label="Tabla de tallas, desliza para ver todas las columnas" tabindex="0">
   <table class="size-chart" aria-describedby="size-chart-note">
    <caption class="sr-only">Referencia de tallas. Medidas pendientes de confirmar.</caption>
    <thead><tr><th scope="col">Talla</th>${sizeGuide.sizes.map(size=>`<th scope="col">${size}</th>`).join('')}</tr></thead>
    <tbody>${sizeGuide.rows.map(row=>`<tr><th scope="row">${row.label}</th>${row.values.map(value=>`<td>${value===null?'<span aria-label="Por confirmar">—</span>':value}</td>`).join('')}</tr>`).join('')}</tbody>
   </table>
  </div>
  <p id="size-chart-note" class="order-hint">Medidas por confirmar con la boutique. Consulta la talla y los ajustes de tu vestido antes de comprar.</p>
  <details class="sizing-personal"><summary>Cómo tomar o compartir mis medidas</summary>
  <fieldset><legend>Sobre tus medidas</legend>
   <div class="sizing-options">
    <label><input type="radio" name="sizing" value="help" checked/><span>Necesito ayuda</span></label>
    <label><input type="radio" name="sizing" value="known"/><span>Ya tengo mis medidas</span></label>
   </div>
  </fieldset>
  <p id="sizing-instructions" class="sizing-instructions">Rodea cada zona con una cinta flexible, horizontal y sin apretar.</p>
  <table class="measurements-table" aria-describedby="sizing-instructions sizing-note">
   <caption class="sr-only">Cómo tomar tus medidas en centímetros</caption>
   <thead><tr><th scope="col">Zona</th><th scope="col">Dónde medir</th><th scope="col" class="measurement-value" data-known-sizing hidden>Tus cm</th></tr></thead>
   <tbody>${measurements.map(([key,label,instruction])=>`<tr><th scope="row">${label}</th><td>${instruction}</td><td class="measurement-value" data-known-sizing hidden><label class="sr-only" for="measure-${key}">${label} en centímetros</label><input id="measure-${key}" name="${key}" type="text" inputmode="decimal" maxlength="6" placeholder="cm"/></td></tr>`).join('')}</tbody>
  </table>
  <div class="sizing-reference" data-known-sizing hidden><label>Talla habitual <span class="optional">(opcional)</span><input name="usualSize" maxlength="40" placeholder="Ej. M o 38"/></label><p class="order-hint">Completa solo lo que sepas. También puedes compartirlo en el chat.</p></div>
  <p id="sizing-note" class="order-hint">Las medidas y los ajustes de cada vestido se confirman con la boutique.</p>
  </details>
 </section>
 <div data-general-consult hidden><label>Ocasión y fecha o visita que tienes en mente <span class="optional">(opcional)</span><input name="occasion" maxlength="180" placeholder="Ej. matrimonio en noviembre; quisiera una cita el martes"/></label><p class="order-hint">Consulta por asesoramiento de imagen o un diseño personalizado. La boutique confirmará el servicio y la cita; esta consulta no reserva un horario.</p></div>`);
const form=dialog.querySelector('form');let selected=products[0];let previousFocus;
function splitSpecs(raw){return String(raw||'').split(/[,;/|·]+/).map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);}
function consultColorHex(name){
 const c=String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(/negro/.test(c))return '#141414';if(/blanco|perla|marfil|hueso|crema/.test(c))return '#f5efe6';
 if(/esmeralda|verde/.test(c))return '#057a55';if(/vino|borgona|guinda/.test(c))return '#6d1323';
 if(/rojo|rubi/.test(c))return '#c81e2b';if(/dorado|oro/.test(c))return '#c89d42';
 if(/plateado|plata/.test(c))return '#aeb6bf';if(/azul noche|marino|azul/.test(c))return '#1e3a8a';
 if(/celeste|turquesa/.test(c))return '#38bdf8';if(/rosa|fucsia/.test(c))return '#ec4899';
 if(/lila|morado/.test(c))return '#7e22ce';if(/camel|nude|beige/.test(c))return '#c8a982';
 if(/marron|chocolate|cafe|tabaco|canela/.test(c))return '#6b3e26';
 if(/multicolor/.test(c))return 'conic-gradient(#d8344c,#eab308,#10b981,#2563eb,#9333ea,#d8344c)';
 return '#7c7366';
}
function renderConsultVariants(){
 const host=dialog.querySelector('#consult-variants');if(!host)return;
 if(!selected){host.hidden=true;host.replaceChildren();return;}
 const variants=Array.isArray(selected.variants)?selected.variants:[];
 const colors=[...new Set([...(selected.colors||[]),...splitSpecs(selected.color),...variants.flatMap(v=>splitSpecs(v.color))])];
 const sizes=[...new Set([...(selected.sizes||[]),...splitSpecs(selected.size),...variants.flatMap(v=>splitSpecs(v.size))])];
 if(!colors.length&&!sizes.length){host.hidden=true;host.replaceChildren();return;}
 host.hidden=false;host.replaceChildren();
 const applyMatch=(nextCol,nextSz)=>{
  if(nextCol)selected.color=nextCol;if(nextSz)selected.size=nextSz;
  const hit=variants.find(v=>(!nextCol||splitSpecs(v.color).some(c=>c.toLowerCase()===nextCol.toLowerCase()))&&(!nextSz||splitSpecs(v.size).some(s=>s.toLowerCase()===nextSz.toLowerCase())))||variants.find(v=>nextCol&&splitSpecs(v.color).some(c=>c.toLowerCase()===nextCol.toLowerCase()));
  if(hit){
   if(hit.display_code)selected.displayCode=hit.display_code;
   if(Number(hit.price_cents)>0)selected.price=Number(hit.price_cents)/100;
   if(hit.image){const imgUrl=hit.image.startsWith('/public/media/')?`https://stock.comunidadfortaleza.com${hit.image}`:hit.image;const ph=dialog.querySelector('#order-photo');if(ph)ph.src=imgUrl;}
   const codeEl=dialog.querySelector('#consult-code');if(codeEl&&selected.displayCode)codeEl.textContent=`Cód. ${selected.displayCode}`;
  }
  renderConsultVariants();update();
 };
 if(colors.length){
  const wrap=document.createElement('div');wrap.className='consult-variant-row';
  for(const col of colors){
   const b=document.createElement('button');b.type='button';const on=selected.color&&selected.color.toLowerCase()===col.toLowerCase();
   b.className=`xl-color-tile${on?' is-selected':''}`;b.setAttribute('aria-pressed',String(!!on));
   const sq=document.createElement('span');sq.className='xl-color-square';sq.style.background=consultColorHex(col);
   const tx=document.createElement('span');tx.textContent=col;b.append(sq,tx);
   b.addEventListener('click',()=>applyMatch(col,selected.size));wrap.appendChild(b);
  }
  host.appendChild(wrap);
 }
 if(sizes.length){
  const wrap=document.createElement('div');wrap.className='consult-variant-row';
  for(const sz of sizes){
   const b=document.createElement('button');b.type='button';const on=selected.size&&selected.size.toLowerCase()===sz.toLowerCase();
   b.className=`xl-size-tile${on?' is-selected':''}`;b.setAttribute('aria-pressed',String(!!on));b.textContent=sz;
   b.addEventListener('click',()=>applyMatch(selected.color,sz));wrap.appendChild(b);
  }
  host.appendChild(wrap);
 }
}
function update(){
 const intent=form.elements.intent.value,city=form.elements.city.value.trim(),notes=form.elements.notes.value.trim();
 dialog.querySelector('[data-consult-city]').hidden=!['lima','province'].includes(intent);
 dialog.querySelector('[data-province-price]').hidden=intent!=='province';
 dialog.querySelector('[data-consult-visit]').hidden=intent!=='visit';dialog.querySelector('[data-consult-fit]').hidden=intent!=='fit';
 const sizingVisible=!!selected&&['fit','lima','province'].includes(intent);
 dialog.querySelector('.consult-sizing').hidden=!sizingVisible;
 dialog.querySelectorAll('[data-known-sizing]').forEach(el=>el.hidden=form.elements.sizing.value!=='known');
 dialog.querySelector('[data-consult-fit]').hidden=!selected||intent!=='fit';
 const lines=['Hola Xiliana Boutique 💛',selected?intents[intent][1]:intent==='visit'?'Quisiera coordinar una cita de asesoría en la boutique.':'Quisiera asesoramiento de imagen para elegir mi vestido, combinar accesorios y consultar opciones de diseño personalizado.'];
 if(selected)lines.push('',`Vestido: ${selected.name}`,`Referencia: ${selected.displayCode || (selected.isLive ? selected.catalogId : 'XL-'+String(selected.id).padStart(3,'0'))}`,`Precio del catálogo: ${money(selected.price)}`,...(selected.color?[`Color elegido: ${selected.color}`]:[]),`Talla: ${selected.size || 'estándar'}`,`Enlace: ${selected.isLive ? (selected.liveHref || location.href) : boutique.url+productPath(selected)}`);
 if(sizingVisible){
  const known=measurements.flatMap(([key,label])=>{const value=form.elements[key].value.trim();return value?[`${label}: ${value} cm`]:[];});
  const usualSize=form.elements.usualSize.value.trim();
  if(usualSize)known.unshift(`Talla habitual: ${usualSize}`);
  lines.push(form.elements.sizing.value==='help'?'Medidas: necesito ayuda para medirme.':known.length?`Mis referencias: ${known.join('; ')}.`:'Medidas: las compartiré en el chat.','Quisiera confirmar las medidas y posibles ajustes antes de comprar.');
 }
 if(!selected&&form.elements.occasion.value.trim())lines.push(`Mi ocasión o visita: ${form.elements.occasion.value.trim()}`);
 if(intent==='visit'&&form.elements.visitPreference.value.trim())lines.push(`Día y horario preferido: ${form.elements.visitPreference.value.trim()}`,'Por favor, confirmen la cita antes de mi visita.');
 if(intent==='province')lines.push(`Envío a provincia de referencia: ${money(boutique.provinceShipping)}. Por favor, confirmen el importe final.`);
 if(city&&['lima','province'].includes(intent))lines.push(`Mi distrito o ciudad: ${city}`);
 if(notes)lines.push('',`Mi pregunta: ${notes}`);
 const message=lines.join('\n');dialog.querySelector('#order-message').textContent=message;dialog.querySelector('#order-whatsapp').href=`https://wa.me/${boutique.phone}?text=${encodeURIComponent(message)}`;
}
export function openOrder(id,mode='availability',displayCodeOverride='',variantSelection={}){
 previousFocus=document.activeElement;document.querySelector('#product-dialog[open]')?.close();
 const staticMatch=products.find(p=>p.id===Number(id))||null;
 const liveMatch=!staticMatch&&typeof window!=='undefined'&&window.__xlLiveItemsById?window.__xlLiveItemsById.get(String(id||'')):null;
 const staticCatalogId=staticMatch?'XL-'+String(staticMatch.id).padStart(3,'0'):'';
 const liveStaticOverride=staticCatalogId&&typeof window!=='undefined'&&window.__xlLiveItemsById?window.__xlLiveItemsById.get(staticCatalogId):null;
 const resolvedStaticCode=staticMatch?(String(displayCodeOverride||'').trim()||(typeof window!=='undefined'&&window.__xlDisplayCodesById?.get(staticCatalogId))||staticMatch.catalogCode||staticCatalogId):'';
 const resolvedLiveCode=liveMatch?(String(liveMatch.display_code||displayCodeOverride||'').trim()||(typeof window!=='undefined'&&window.__xlDisplayCodesById?.get(liveMatch.catalog_id))||String(liveMatch.catalog_id||'').replace(/^ACC:/i,'')):'';
 const staticOriginalPrice=staticMatch?.originalPrice?Number(staticMatch.originalPrice):null;
 const liveStaticOrigPrice=liveStaticOverride&&Number(liveStaticOverride.original_price_cents)>0?Number(liveStaticOverride.original_price_cents)/100:null;
 const liveMatchOrigPrice=liveMatch&&Number(liveMatch.original_price_cents)>0?Number(liveMatch.original_price_cents)/100:null;
 selected=staticMatch?{...staticMatch,name:liveStaticOverride?.name||staticMatch.name,price:liveStaticOverride&&Number(liveStaticOverride.price_cents)>0?Number(liveStaticOverride.price_cents)/100:staticMatch.price,originalPrice:liveStaticOrigPrice??staticOriginalPrice,displayCode:resolvedStaticCode,size:variantSelection?.size||liveStaticOverride?.size||staticMatch.size||'',color:variantSelection?.color||liveStaticOverride?.color||'',colors:liveStaticOverride?.colors||[],sizes:liveStaticOverride?.sizes||[],variants:liveStaticOverride?.variants||[],liveImageUrl:liveStaticOverride?.resolvedImage||''}:(liveMatch?{id:liveMatch.catalog_id,isLive:true,catalogId:liveMatch.catalog_id,displayCode:resolvedLiveCode,name:liveMatch.name,category:liveMatch.category,price:Number(liveMatch.price_cents||0)/100,originalPrice:liveMatchOrigPrice,size:variantSelection?.size||splitSpecs(liveMatch.size)[0]||'',color:variantSelection?.color||splitSpecs(liveMatch.color)[0]||'',colors:liveMatch.colors||[],sizes:liveMatch.sizes||[],variants:liveMatch.variants||[],liveImageUrl:liveMatch.resolvedImage||'',liveHref:location.href}:null);
 form.reset();form.elements.intent.value=Object.hasOwn(intents,mode)?mode:'availability';if(!selected&&mode!=='visit')form.elements.intent.value='fit';dialog.querySelectorAll('details').forEach(el=>el.open=false);
 dialog.querySelector('.consult-product').hidden=!selected;dialog.querySelector('[data-general-consult]').hidden=!!selected;
 dialog.querySelector('#order-title').textContent=selected?'¿Te enamoró este vestido?':'Encuentra tu próximo look.';
 for(const input of form.querySelectorAll('[name="intent"]'))input.closest('label').hidden=!selected&&!['fit','visit'].includes(input.value);
 form.querySelector('[name="intent"][value="fit"]').nextElementSibling.textContent=selected?'Asesoría de medidas':'Elegir mi vestido';
 form.querySelector('[name="intent"][value="visit"]').nextElementSibling.textContent=selected?'Verlo en tienda':'Coordinar una cita';
 if(selected){
 const photo=dialog.querySelector('#order-photo');photo.src=selected.liveImageUrl||(selected.isLive?'/images/foto-pendiente.svg':displayImage(selected).replace(/^\.\//,'/'));photo.alt=selected.name;
 dialog.querySelector('#order-category').textContent=selected.category;dialog.querySelector('#order-product-name').textContent=selected.name;const consultPriceEl=dialog.querySelector('#consult-price');consultPriceEl.replaceChildren(document.createTextNode(money(selected.price)));if(selected.originalPrice>selected.price){const del=document.createElement('del');del.textContent=money(selected.originalPrice);consultPriceEl.appendChild(del);}consultPriceEl.classList.toggle('price--sale',selected.category==='Liquidación'||selected.originalPrice>selected.price);const rawCode=String(selected.displayCode||'').trim();const codeEl=dialog.querySelector('#consult-code');if(codeEl)codeEl.textContent=rawCode?`Cód. ${rawCode}`:'';}else{const codeEl=dialog.querySelector('#consult-code');if(codeEl)codeEl.textContent='';}
 renderConsultVariants();update();if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
}
if (typeof window === 'undefined' || !window.__xlOrderTriggerBound) {
  document.addEventListener('click',event=>{const trigger=event.target.closest('[data-order-id], [data-order-visit], [data-advice]');if(!trigger)return;event.preventDefault();openOrder(trigger.dataset.orderId,trigger.hasAttribute('data-order-visit')?'visit':trigger.hasAttribute('data-advice')?'fit':'availability',trigger.dataset.productCode||'',{color:trigger.dataset.selectedColor||'',size:trigger.dataset.selectedSize||''});});
}
dialog.querySelector('.order-close').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
dialog.addEventListener('close',()=>{if(previousFocus?.isConnected)previousFocus.focus();});
form.addEventListener('input',update);form.addEventListener('change',update);form.addEventListener('submit',event=>event.preventDefault());
