const fs = require("node:fs/promises");
const path = require("node:path");
const mkdir = fs.mkdir;
const root = path.resolve(".next")+path.sep;
fs.mkdir = async function(dir,opt){
  if(!opt?.recursive || typeof dir !=="string" || !path.resolve(dir).startsWith(root)) return mkdir(dir,opt);
  for(let i=0;i<5;i++){
    try {return await mkdir(dir,opt);}
    catch(err){
      if(err.code!=="EPERM"||i===4) throw err;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
  }
};
