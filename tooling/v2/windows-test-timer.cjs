if(process.platform==='win32'){
 const period={return:'u32',arguments:['u32']};
 const win=require('node:ffi').dlopen('C:/Windows/System32/winmm.dll',{timeBeginPeriod:period,timeEndPeriod:period});
 if(win.functions.timeBeginPeriod(1)===0)process.once('exit',()=>{win.functions.timeEndPeriod(1);win.lib.close()});
}
