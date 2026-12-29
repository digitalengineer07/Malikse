import type { RegionBoundaryOptions } from "./regionBoundaryLayer";
import { regionBoundaryScript } from "./regionBoundaryScript";
import { parcelTileUrl } from "./parcelMap";
import { googlePlacesScript } from "./googlePlacesScript";
export type MapPoint = { lat: number; lng: number };
export type NativeMapAssets = { leafletJs: string; leafletCss: string; vectorGridJs: string };
export type MapPin = MapPoint & { id: string; label: string; title: string; photo?: string; area?: string; location?: string };
export type MapFocus = MapPoint & { zoom: number; label?: string };
export type SearchCircle = MapPoint & { radiusMeters: number; label?: string };
export const propertyZoomStyles = `
.property-zoom-map .leaflet-control-zoom {
  display: flex; flex-direction: column; gap: 5px;
  border: 0; background: transparent; box-shadow: none;
}
.property-zoom-map .leaflet-control-zoom a {
  display: grid; place-items: center; width: 44px; height: 44px;
  border: 0; border-radius: 11px; color: #14263E; background: #fff;
  box-shadow: 0 2px 5px rgba(20,38,62,.15);
  font: 700 24px/1 system-ui, sans-serif;
}
.property-zoom-map .leaflet-control-zoom a:hover,
.property-zoom-map .leaflet-control-zoom a:focus-visible { background: #FCC61C; }
.property-zoom-map .leaflet-control-zoom a.leaflet-disabled { color: #536174; background: #E8EAF0; }
`;
export type NativeMapOptions = { pins?: MapPin[]; points?: MapPoint[]; parcels?: { id: string; points: MapPoint[] }[]; satellite?: boolean; editable?: boolean; marketplace?: boolean; zoomControls?: boolean; twoFingerPan?: boolean; fixedPreview?: boolean; focus?: MapFocus; regions?: RegionBoundaryOptions };

export function validMapPoint(point: Partial<MapPoint> | null | undefined): point is MapPoint {
  return (
    !!point &&
    typeof point.lat === "number" &&
    typeof point.lng === "number" &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lng) <= 180
  );
}

/** Rejects (0, 0) Null Island placeholders used by un-resolved autocomplete candidates. */
export function validParcelPoint(point: Partial<MapPoint> | null | undefined): point is MapPoint {
  return validMapPoint(point) && (Math.abs(point.lat) > 0.001 || Math.abs(point.lng) > 0.001);
}

/** Only JSON data enters the script; labels are rendered through textContent. */
export function nativeMapHtml(options: NativeMapOptions, assets?: NativeMapAssets): string {
  const data = JSON.stringify({ ...options, pins: (options.pins ?? []).filter(validMapPoint), points: (options.points ?? []).filter(validMapPoint) }).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  const inlineScript = (source: string) => `<script>${source.replace(/<\/script/gi, "<\\/script")}\n</script>`;
  const css = assets ? `<style>${assets.leafletCss.replace(/<\/style/gi, "<\\/style").replace(/url\(images\//g, "url(https://unpkg.com/leaflet@1.9.4/dist/images/")}</style>` : '<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">';
  const leaflet = assets ? inlineScript(assets.leafletJs) : '<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" onerror="send(\'error\')"></script>';
  const vectorGrid = !options.regions ? "" : assets ? inlineScript(assets.vectorGridJs) : '<script src="https://unpkg.com/leaflet.vectorgrid@1.3.0/dist/Leaflet.VectorGrid.bundled.min.js" onerror="send(\'boundaryError\')"></script>';
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">${css}<style>
html,body,#map{height:100%;width:100%;margin:0}body{background:#F7F4EC;font-family:Arial,sans-serif}.leaflet-zoom-animated,.leaflet-tile{will-change:transform}.pin-wrap{display:flex;flex-direction:column;align-items:center;width:max-content;transform:translate(-50%,-100%);pointer-events:auto}.price{display:inline-block;background:#14263E;color:#FCC61C;padding:6px 12px;border:2px solid white;border-radius:20px;font-size:12.5px;font-weight:bold;white-space:nowrap;box-shadow:0 3px 8px #0004;line-height:1.2}.price.selected{background:#FCC61C;color:#14263E;border-color:#14263E}.price-stem{width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid #14263E;margin-top:-1px}.price.selected+.price-stem{border-top-color:#14263E}.price-dot{width:10px;height:10px;border-radius:50%;background:#FCC61C;border:2.5px solid #14263E;box-shadow:0 0 0 2px #fff,0 2px 5px #0005;margin-top:1px}.search-pin{display:flex;flex-direction:column;align-items:center;width:168px;pointer-events:none}.search-pin-label{background:#DC2626;color:#fff;padding:4px 9px;border-radius:14px;border:2px solid #fff;font-size:11px;font-weight:bold;white-space:nowrap;max-width:162px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 3px 8px #0004}.search-pin-dot{width:14px;height:14px;margin-top:3px;border-radius:7px;background:#DC2626;border:3px solid #fff;box-shadow:0 2px 6px #0005}.vertex{background:#fff;border:3px solid #059669;border-radius:50%;box-sizing:border-box}.tools{position:absolute;bottom:25px;left:10px;right:10px;z-index:1000;display:flex;gap:8px;justify-content:center}.tools button{min-height:44px;padding:8px 16px;background:white;border:1px solid #cbd5e1;border-radius:12px;color:#19334a;font-weight:bold}.tools button:disabled{opacity:.5}.leaflet-control-attribution{font-size:9px}
${options.zoomControls ? propertyZoomStyles : ""}
</style></head><body><div id="map" class="${options.zoomControls ? "property-zoom-map" : ""}" aria-label="Property map"></div><script>
function send(type,payload){window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({type,payload}));}
</script>${leaflet}${vectorGrid}<script>
try {
const data=${data};
const mapEl=document.getElementById('map');
if(data.twoFingerPan)mapEl.style.touchAction='pan-y pinch-zoom';
const map=L.map('map',{preferCanvas:true,zoomSnap:0,zoomDelta:0.5,bounceAtZoomLimits:false,fadeAnimation:false,inertia:!data.fixedPreview,inertiaDeceleration:3000,scrollWheelZoom:false,zoomControl:!!data.zoomControls,...(data.editable?{touchZoom:false,doubleClickZoom:false,boxZoom:false}:{}),...(data.twoFingerPan?{dragging:false,touchZoom:true,doubleClickZoom:false,boxZoom:false}:{}),...(data.fixedPreview?{dragging:false,touchZoom:false,doubleClickZoom:false,boxZoom:false,keyboard:false,zoomControl:false,tap:false}:{}),...(data.marketplace?{minZoom:3.8,maxZoom:18,maxBounds:[[4,64],[39,101]]}:{})}).setView([25.6,85.1],7);
let isProgrammaticMove=false;
let hasFittedBounds=false;
let userInteracted=false;
let lastFitW=0;
let lastFitH=0;
const hasValidCoords=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180&&(Math.abs(p.lat)>0.001||Math.abs(p.lng)>0.001);
map.on('dragstart zoomstart',()=>{if(!isProgrammaticMove&&hasFittedBounds)userInteracted=true;});
if(data.twoFingerPan){
 let twoActive=false;
 mapEl.addEventListener('touchstart',e=>{
  if(e.touches.length>=2){
   mapEl.style.touchAction='none';
   if(!twoActive){twoActive=true;send('gesture',true);}
   if(map._animatingZoom){map._animatingZoom=false;map._onZoomTransitionEnd && map._onZoomTransitionEnd();}
  }
 },{passive:true,capture:true});
 const endGesture=e=>{
  if(e.touches.length<2 && twoActive){
   twoActive=false;
   mapEl.style.touchAction='pan-y pinch-zoom';
   send('gesture',false);
  }
 };
 mapEl.addEventListener('touchend',endGesture,{passive:true,capture:true});
 mapEl.addEventListener('touchcancel',endGesture,{passive:true,capture:true});
}
const focusLayer=L.layerGroup().addTo(map);
function renderFocusPin(lat,lng,label){
 focusLayer.clearLayers();
 if(!label||!Number.isFinite(lat)||!Number.isFinite(lng))return;
 L.circle([lat,lng],{radius:900,color:'#DC2626',weight:1.2,opacity:0.25,fillColor:'#FCC61C',fillOpacity:0.1}).addTo(focusLayer);
 const wrap=document.createElement('div');wrap.className='search-pin';
 const badge=document.createElement('span');badge.className='search-pin-label';badge.textContent=label;
 const dot=document.createElement('span');dot.className='search-pin-dot';
 wrap.appendChild(badge);wrap.appendChild(dot);
 L.marker([lat,lng],{zIndexOffset:900,icon:L.divIcon({html:wrap,className:'',iconSize:[168,46],iconAnchor:[84,46]})}).addTo(focusLayer);
}
window.clearFocusPin=()=>focusLayer.clearLayers();
window.focusMap=(lat,lng,zoom,label)=>{
 renderFocusPin(lat,lng,label);
 map.flyTo([lat,lng],zoom,{animate:true,duration:0.55});
};
const searchCircleLayer=L.layerGroup().addTo(map);
window.setSearchCircle=(lat,lng,radius)=>{
 searchCircleLayer.clearLayers();
 if(Number.isFinite(lat)&&Number.isFinite(lng)&&Number.isFinite(radius)&&radius>0&&(Math.abs(lat)>0.001||Math.abs(lng)>0.001)){
  L.circle([lat,lng],{radius,color:'#FCC61C',weight:2.5,dashArray:'6,4',fillColor:'#FCC61C',fillOpacity:0.16,interactive:false}).addTo(searchCircleLayer);
 }
};
window.zoomParcelMap=(delta)=>map.setZoom(map.getZoom()+delta);
let tiles;
function setLayer(satellite){
 if(tiles)map.removeLayer(tiles);
 tiles=L.tileLayer(satellite ? (data.marketplace ? 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}' : ${JSON.stringify(parcelTileUrl)}) : 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',{subdomains:'0123',maxZoom:19,updateWhenIdle:true,updateWhenZooming:false,keepBuffer:4,attribution:'Map data &copy; <a href="https://maps.google.com">Google</a>'}).addTo(map);
}
setLayer(!!data.satellite);
window.setParcelSatellite=(sat)=>{setLayer(!!sat);};
let loaded=false;
tiles.on('tileload',()=>{if(!loaded){loaded=true;send('ready');}});
let points=(data.points||[]).filter(hasValidCoords),closed=points.length>=3;
const parcel=L.layerGroup().addTo(map);
let undoButton,clearButton,finishButton;
function draw(){
 parcel.clearLayers();
 if(points.length>=2){
  const coordinates=points.map(p=>[p.lat,p.lng]);
  if(closed){
   L.polygon(coordinates,{color:'#ffffff',weight:5,opacity:0.8,fill:false,lineJoin:'round',interactive:false}).addTo(parcel);
   L.polygon(coordinates,{color:'#10B981',weight:3,fillColor:'#059669',fillOpacity:.28,lineJoin:'round'}).addTo(parcel);
  }else{
   L.polyline(coordinates,{color:'#059669',weight:3}).addTo(parcel);
  }
 }
 if(!data.fixedPreview){
  points.forEach((p,i)=>{
   const marker=L.marker([p.lat,p.lng],{draggable:!!data.editable,icon:L.divIcon({className:'vertex',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(parcel);
   marker.on('dragend',()=>{const p=marker.getLatLng();points[i]={lat:p.lat,lng:p.lng};draw();send('points',points);});
  });
 }
 if(undoButton){undoButton.disabled=!points.length;clearButton.disabled=!points.length;finishButton.disabled=points.length<3||closed;}
}
const bounds=[];
let renderedParcelCount=0;
let renderedPinCount=0;
const propertyLayer=L.layerGroup().addTo(map);
const propertyLabels=new Map();
window.selectPropertyPin=id=>{
 map.getContainer().querySelector('.price.selected')?.classList.remove('selected');
 propertyLabels.get(id)?.classList.add('selected');
};
function updateProperties(pins,parcels){
propertyLayer.clearLayers();
propertyLabels.clear();
bounds.length=0;
renderedParcelCount=0;
renderedPinCount=0;
(parcels || []).forEach(parcel=>{
 const coordinates=(parcel.points||[]).filter(hasValidCoords).map(p=>[p.lat,p.lng]);
 if(coordinates.length<3)return;
 renderedParcelCount++;
 if(!data.marketplace){
  L.polygon(coordinates,{color:'#ffffff',weight:5,opacity:0.85,fill:false,lineJoin:'round',interactive:false}).addTo(propertyLayer);
 }
 L.polygon(coordinates,{color:data.marketplace?'#0284C7':'#10B981',weight:data.marketplace?2.5:3,fillColor:data.marketplace?'#38BDF8':'#059669',fillOpacity:data.marketplace?.25:.28,lineJoin:'round'}).addTo(propertyLayer).on('click',()=>send('select',parcel.id));
 coordinates.forEach(p=>bounds.push(p));
});
(pins || []).filter(hasValidCoords).forEach(pin=>{
 renderedPinCount++;
 const wrap=document.createElement('div');wrap.className='pin-wrap';
 const label=document.createElement('div');label.className='price';label.textContent=pin.label;
 const stem=document.createElement('div');stem.className='price-stem';
 const dot=document.createElement('div');dot.className='price-dot';
 wrap.appendChild(label);wrap.appendChild(stem);wrap.appendChild(dot);
 propertyLabels.set(pin.id,label);
 const marker=L.marker([pin.lat,pin.lng],{title:pin.title,icon:L.divIcon({html:wrap,className:'',iconSize:[0,0],iconAnchor:[0,0]})}).addTo(propertyLayer);
 marker.on('click',()=>{
  window.selectPropertyPin(pin.id);
  send('select',pin.id);
 });
 bounds.push([pin.lat,pin.lng]);
});
points.forEach(p=>bounds.push([p.lat,p.lng]));
}
function fitPropertyBounds(){
 if(!bounds.length)return;
 map.invalidateSize({pan:false});
 const size=map.getSize();
 // Android WebView frequently initializes at 0x0 before layout completes; wait for real dimensions.
 if(size.x<40||size.y<40)return;
 lastFitW=size.x;
 lastFitH=size.y;
 const hasBoundary=renderedParcelCount>0||points.length>=3;
 const singlePinOnly=!hasBoundary&&renderedPinCount===1&&bounds.length===1;
 const padX=Math.min(54,Math.max(28,Math.floor(size.x*0.14)));
 const padTop=Math.min(72,Math.max(52,Math.floor(size.y*0.2)));
 const padBottom=Math.min(48,Math.max(28,Math.floor(size.y*0.12)));
 const maxZoom=singlePinOnly?17:(hasBoundary?19:14);
 isProgrammaticMove=true;
 try{
  if(singlePinOnly){
   map.setView(bounds[0],maxZoom,{animate:false});
  }else{
   map.fitBounds(bounds,{paddingTopLeft:[padX,padTop],paddingBottomRight:[padX,padBottom],maxZoom,animate:false});
  }
  hasFittedBounds=true;
 }finally{
  isProgrammaticMove=false;
 }
}
function applyInitialView(force){
 if(data.focus&&Number.isFinite(data.focus.lat)&&Number.isFinite(data.focus.lng)&&Math.abs(data.focus.lat)<=90&&Math.abs(data.focus.lng)<=180&&Number.isFinite(data.focus.zoom)){
  map.invalidateSize({pan:false});
  const size=map.getSize();
  if(size.x<40||size.y<40)return;
  if(!force&&hasFittedBounds&&size.x===lastFitW&&size.y===lastFitH)return;
  lastFitW=size.x;lastFitH=size.y;
  renderFocusPin(data.focus.lat,data.focus.lng,data.focus.label);
  isProgrammaticMove=true;
  try{map.setView([data.focus.lat,data.focus.lng],Math.max(1,Math.min(19,data.focus.zoom)),{animate:false});hasFittedBounds=true;}
  finally{isProgrammaticMove=false;}
  return;
 }
 if(!bounds.length)return;
 const size=map.getSize();
 if(!force&&hasFittedBounds&&!data.fixedPreview)return;
 if(!force&&hasFittedBounds&&data.fixedPreview&&size.x===lastFitW&&size.y===lastFitH)return;
 fitPropertyBounds();
}
window.fitPropertyBounds=fitPropertyBounds;
window.updatePropertyData=(pins,parcels,fit)=>{
 updateProperties(pins,parcels);
 if(fit)requestAnimationFrame(fitPropertyBounds);
};
updateProperties(data.pins,data.parcels);
${options.regions ? `let removeRegions;
window.updateRegions = regions => {
 if(removeRegions) { removeRegions(); removeRegions=undefined; }
 if(!regions.groups.length)return;
 try { removeRegions=(${regionBoundaryScript})(L,map,regions,key=>send('select',key),()=>send('boundaryError')); } catch(error) { send('boundaryError'); }
};
window.updateRegions(data.regions);` : ""}
${options.marketplace ? `
const places=(${googlePlacesScript})({env:{EXPO_PUBLIC_GOOGLE_MAPS_API_KEY:${JSON.stringify(process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || "").replace(/</g, "\\u003c")}}});
window.runPlaceRequest=async request=>{
 if(!['fetchGooglePlaceSuggestions','geocodePlaceId','geocodeAddress'].includes(request.method))return;
 try{send('placeResult',{id:request.id,result:await places[request.method](request.value)});}
 catch(error){send('placeResult',{id:request.id,result:null});}
};
const controls=document.createElement('div');controls.className='tools';controls.style.cssText='top:12px;bottom:auto;left:auto;right:12px;flex-direction:column';
function control(label,action){const b=document.createElement('button');b.textContent=label;b.onclick=action;controls.appendChild(b);return b;}
control('+',()=>map.zoomIn());control('−',()=>map.zoomOut());
control('Reset',()=>map.setView([25.65,85.35],7.5));
control('Near me',()=>send('locate'));
let satellite=false;
const layerButton=control('Satellite',()=>{satellite=!satellite;setLayer(satellite);layerButton.textContent=satellite?'Street':'Satellite';});
document.body.appendChild(controls);
` : ""}
applyInitialView(true);
if(data.editable){
 const tools=document.createElement('div');tools.className='tools';
 let editMode='boundary', pin;
 window.setParcelEditMode=(mode)=>{
  editMode=mode;
  tools.style.display=mode==='boundary'?'flex':'none';
  finishButton.style.display='none';
  closed=mode!=='boundary'&&points.length>=3;
  draw();
 };
 function button(label,action){const b=document.createElement('button');b.textContent=label;b.onclick=action;tools.appendChild(b);return b;}
 undoButton=button('Undo',()=>{points.pop();closed=false;draw();send('points',points);});
 clearButton=button('Clear',()=>{points=[];closed=false;draw();send('points',points);});
 finishButton=button('Finish',()=>{closed=true;draw();send('points',points);});
 document.body.appendChild(tools);
 map.on('click',e=>{
  if(editMode==='pin'){
   if(pin)pin.remove();
   pin=L.circleMarker(e.latlng,{radius:8,color:'#14263E',fillColor:'#FCC61C',fillOpacity:1}).addTo(map);
   send('parcelPin',{lat:e.latlng.lat,lng:e.latlng.lng});
   return;
  }
  if(editMode!=='boundary'||closed||points.length>=500)return;
  points.push({lat:e.latlng.lat,lng:e.latlng.lng});draw();send('points',points);
 });
}
draw();
applyInitialView(false);
// Re-fit after WebView layout completes so pins & parcel boundaries never stick at (0,0).
const refitIfNeeded=()=>{
 map.invalidateSize({pan:false});
 if(data.fixedPreview||(!userInteracted&&!hasFittedBounds)){
  applyInitialView(!!data.fixedPreview);
 }
};
requestAnimationFrame(refitIfNeeded);
setTimeout(refitIfNeeded,120);
setTimeout(refitIfNeeded,400);
if(typeof ResizeObserver!=='undefined'){
 new ResizeObserver(refitIfNeeded).observe(mapEl);
}
window.addEventListener('load',refitIfNeeded);
window.addEventListener('resize',refitIfNeeded);
// The controls are usable before slow tile servers deliver their first image.
send('ready');
} catch(error){send('error');}
</script></body></html>`;
}
