import type {Config} from './sim.ts'

// Probabilities are per eligible action. A profile never writes into user settings.
const standard={
 double:.12,steal:.15,swap:.15,manualSwap:.15,hatMin:180,hatMax:300,manualDelay:0,
 stack:.20,toss:.30,gentle:.60,vault:.12,upset:.35
}
const lively={
 double:.20,steal:.25,swap:.30,manualSwap:.40,hatMin:60,hatMax:120,manualDelay:5,
 stack:.35,toss:.50,gentle:1,vault:.25,upset:.60
}
const party={
 double:.35,steal:.50,swap:.60,manualSwap:.75,hatMin:10,hatMax:20,manualDelay:2,
 stack:.65,toss:.80,gentle:1,vault:.50,upset:.90
}
export function behavior(cfg:Config){
 return cfg.party?party:cfg.voiceMode===3?lively:standard
}
export const intervals=[
 {label:'偶尔',min:20,max:45,partyMin:120,partyMax:240},
 {label:'标准',min:10,max:25,partyMin:45,partyMax:90},
 {label:'频繁',min:3,max:8,partyMin:15,partyMax:30}
] as const
export const intervalText=(i:number,party:boolean)=>{
 const t=intervals[i]
 return t.label+' · '+(party?(i===0?'2–4 分钟':t.partyMin+'–'+t.partyMax+' 秒'):t.min+'–'+t.max+' 分钟')
}
