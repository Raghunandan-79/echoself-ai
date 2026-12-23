"""Local stdio MCP server. Only exposes the EchoSelf asset build and validation."""
import json, os, shutil, subprocess, sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
exe=os.environ.get("BLENDER_EXE") or shutil.which("blender") or r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
def invoke(method,p):
    if method=="initialize":
        return dict(protocolVersion="2025-03-26",capabilities={"tools":{}},serverInfo=dict(name="EchoSelf-Blender",version="1.0"))
    if method=="ping":return {}
    tools=["build_mentor","check_mentor","build_kabir","build_lee"]
    if method=="tools/list":
        return {"tools":[dict(name=t,description=t.replace("_"," ")+" in Blender",inputSchema={"type":"object","properties":{},"additionalProperties":False}) for t in tools]}
    if method!="tools/call" or p.get("name") not in tools or p.get("arguments"):raise ValueError("Unknown tool or arguments")
    cmd=[exe,"--background","--factory-startup","--disable-autoexec","-t","4","--python-exit-code","1","--python",str(root/"avatar"/(p["name"]+".py"))]
    run=subprocess.run(cmd,cwd=root,capture_output=True,encoding="utf8",errors="replace",timeout=420)
    return {"isError":bool(run.returncode),"content":[{"type":"text","text":(run.stdout+run.stderr)[-1100:]}]}
for line in sys.stdin:
    msg=json.loads(line)
    if "id" not in msg:continue
    response={"jsonrpc":"2.0","id":msg["id"]}
    try:response["result"]=invoke(msg["method"],msg.get("params",{}))
    except Exception as e:response["error"]={"code":-32603,"message":str(e)}
    print(json.dumps(response),flush=True)


