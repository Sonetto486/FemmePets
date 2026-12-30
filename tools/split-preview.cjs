// Development only. Two real transparent windows on one monitor. No Windows settings changes.
exports.displays=primary=>{
  const area=primary.workArea,half=Math.floor(area.width/2)
  return [0,1].map(i=>{
    const workArea={...area,x:area.x+i*half,width:i?area.width-half:half}
    return {id:101+i,label:i?'右侧模拟屏':'左侧模拟屏',bounds:workArea,workArea,scaleFactor:primary.scaleFactor}
  })
}
