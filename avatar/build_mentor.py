import bpy as b
import json,wave
from math import *
from mathutils import Vector
from pathlib import Path
root=Path(__file__).resolve().parents[1]
dest=root/'public/avatars/iman'
dest.mkdir(exist_ok=True,parents=True)
b.ops.object.select_all(action='SELECT')
b.ops.object.delete(use_global=False)
sc=b.context.scene
def mat(name,col,rough=.55):
    m=b.data.materials.new(name);m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF")
    c=tuple((int(col[i:i+2],16)/255)**2.2 for i in (0,2,4))+(1,)
    p.inputs['Base Color'].default_value=c;m.diffuse_color=c;p.inputs['Roughness'].default_value=rough
    return m
skin=mat('Cinnamon','CE8057');lip=mat('Vermilion','A74C42');pink=mat('Rose','CF6758')
ear=mat('Warm shadow','A35238');hair=mat('Espresso','261921',.42);silk=mat('Chestnut','39222A',.41)
lash=mat('Ink','21151C');pupil=mat('Pupil','100C13',.23);iris=mat('Amber','75412B',.32)
white=mat('Ivory','FFF4DF');light=mat('Spark','FFFFFF');dark=mat('Mouth','380F1C',.94)
teal=mat('Ocean twill','124448');trim=mat('Sea glass','28706D');gold=mat('Brass','FFBE62',.32)
def empty(name,p=(0,0,0)):
    o=b.data.objects.new(name,None);sc.collection.objects.link(o);o.location=p;return o
head=empty("Head")
def finish(o,m,parent):
    o.parent=parent;o.data.materials.append(m)
    for f in o.data.polygons:f.use_smooth=True
    return o
def ball(name,p,size,m,parent=head,angle=0,n=32):
    b.ops.mesh.primitive_uv_sphere_add(segments=n,ring_count=n//2,location=p)
    o=b.context.object;o.name=name;o.scale=size;o.rotation_euler[1]=angle
    return finish(o,m,parent)
def grid(name,rows,m,parent=head,wrap=True):
    w=len(rows[0]);v=sum(rows,[]);f=[]
    for j in range(len(rows)-1):
        for i in range(w if wrap else w-1):
            a=j*w+i;c=j*w+(i+1)%w;f.append((a,c,c+w,a+w))
    d=b.data.meshes.new(name);d.from_pydata(v,[],f);d.update()
    o=b.data.objects.new(name,d);sc.collection.objects.link(o)
    return finish(o,m,parent)
def lathe(name,profile,m,parent=None):
    rows=[[(r*sin(a*pi/36),y-d*cos(a*pi/36),z) for a in range(72)] for z,r,d,y in profile]
    o=grid(name,rows,m,parent)
    mod=o.modifiers.new('Tailoring','SUBSURF');mod.levels=2
    b.context.view_layer.objects.active=o;b.ops.object.modifier_apply(modifier=mod.name)
    return o
def sweep(name,path,radii,m,depth=1,parent=head):
    rows=[];P=list(map(Vector,path))
    for k in range(25):
        t=k/24;q=1-t
        a=q**3*P[0]+3*t*q*q*P[1]+3*t*t*q*P[2]+t**3*P[3]
        d=(q*q*(P[1]-P[0])+2*q*t*(P[2]-P[1])+t*t*(P[3]-P[2])).normalized()
        x=d.cross(Vector((0,1,0))).normalized();y=d.cross(x)
        r=q**3*radii[0]+3*q*q*t*radii[1]+3*q*t*t*radii[2]+t**3*radii[3]
        rows.append([tuple(a+r*(x*cos(j*pi/8)+depth*y*sin(j*pi/8))) for j in range(16)])
    return grid(name,rows,m,parent)
def key(o,name,fn):
    if not o.data.shape_keys:o.shape_key_add(name="Basis")
    k=o.shape_key_add(name=name,from_mix=False);k.value=0
    for i,v in enumerate(k.data):v.co=fn(*v.co,i)
    return k
# Continuous head surface with a split seam at the vermilion border.
def G(t):return exp(-t*t)
def surface(a,z):
    width=1-.035*G((z-.12)/.51)+.078*G((z-.24)/.33)
    r=sqrt(max(.0001,1-((z-1.38)/1.38)**2))
    x=width*r*sin(a);c=cos(a);y=-.97*r*c-.318*G((z-.25)/.55)*max(c,0)
    if c>0:
        y+=.064*G((abs(x)-.385)/.265)*G((z-1.32)/.215)
        y-=.079*G((abs(x)-.5)/.27)*G((z-1.02)/.26)
        y-=.118*G(x/.126)*G((z-1.22)/.36)+.205*G(x/.158)*G((z-1.025)/.124)
        y-=.086*G(x/.48)*G((z-.69)/.26)
        z+=.046*G((abs(x)-.36)/.164)*G((z-.66)/.2)
    return x,y,z
N=128
zs=[.66*(i/32)**1.32 for i in range(33)]+[.66+2.1*(i/82)**1.4 for i in range(83)]
rows=[];weights=[]
for j,z in enumerate(zs):
    row=[]
    for i in range(N):
        a=i*2*pi/N;x,y,h=surface(a,z);u=x/.378
        w=max(0,1-u*u)**.84 if cos(a)>0 else 0
        upper=j>=33;sg=1 if upper else -1
        thick=(.054+.027*G((abs(u)-.28)/.19) if upper else .084)*w
        dist=abs(z-.66)
        h+=sg*(.001*w+.004)*G(dist/.09)
        y-=.054*w*G(dist/.078)
        row.append((x,y,h))
        weights.append((w,dist,sg,thick))
    rows.append(row)
face=grid('Iman',rows,skin)
for m in (lip,pink,dark):face.data.materials.append(m)
for f in face.data.polygons:
    j=f.index//N
    w,d,sg,th=weights[f.vertices[0]]
    if w>0 and j==32:f.material_index=3
    elif w>0 and d<th:f.material_index=1 if sg>0 else 2
# Replace stretched seam faces with an actual cavity.
import bmesh
bm=bmesh.new();bm.from_mesh(face.data)
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index==3],context='FACES_ONLY')
bm.to_mesh(face.data);bm.free()
# Mouth aperture is sculpted into the face, including chin and cheek follow-through.
poses={'viseme_aa':(.274,1,.01),'viseme_E':(.165,1.16,0),'viseme_I':(.095,1.09,0),'viseme_O':(.21,.72,.087),'viseme_U':(.114,.56,.13),'viseme_PP':(-.009,.96,.025),'viseme_FF':(.078,1,-.015),'viseme_TH':(.135,1.02,0),'viseme_DD':(.124,1.04,0),'viseme_kk':(.18,.94,.015),'viseme_CH':(.113,.79,.064),'viseme_SS':(.066,1.1,0),'viseme_nn':(.14,1.03,0),'viseme_RR':(.12,.85,.057),'jawOpen':(.31,1,0),'mouthPucker':(.018,.59,.128),'mouthFunnel':(.09,.73,.086),'mouthClose':(-.009,1,0),'mouthSmile':(.048,1.11,0),'mouthFrown':(.006,.96,0)}
for name,(gap,wide,pout) in poses.items():
    def move(x,y,z,i):
        w,d,sg,th=weights[i];front=max(0,min(1,-y*2))
        a=front*G(x/.55)*G(d/.225)
        jaw=front*G(x/.57)*(1-exp(-d*6)) if sg<0 else 0
        if wide<.85:w=w**1.55
        offset=(.23 if sg>0 else -.77)*gap*w*(G(d/.19) if sg>0 else G(d/.42))
        offset-=jaw*gap*.39
        if name in ('mouthSmile','mouthFrown'):offset+=(.09 if name=='mouthSmile' else -.074)*G((abs(x)-.37)/.21)*G(d/.23)*front
        if name=='viseme_FF' and sg<0:y+=.07*w*G(d/.13)
        return x+x*(wide-1)*a*1.35,y-pout*a+.025*jaw,z+offset
    key(face,name,move)
ball('Oral cavity',(0,-.881,.606),(.334,.11,.17),dark)
for i in range(-4,4):
    x=(i+.5)*.076
    ball('Enamel',(x,-.972+.44*x*x,.697+.12*x*x),(.048,.045,.077),white,n=16)
tongue=ball('Tongue',(0,-.882,.474),(.22,.068,.056),pink)
key(tongue,'viseme_TH',lambda x,y,z,i:(x,y-1.12,z+2.7))
key(tongue,'viseme_nn',lambda x,y,z,i:(x,y-.2,z+1.7))
for s,side in [(-1,'Right'),(1,'Left')]:
    ball('Ear',(.936*s,0,1.054),(.194,.142,.302),skin,angle=s*.2)
    ball('Concha',(.992*s,-.116,1.064),(.096,.044,.177),ear,angle=s*.2)
    ball('Tragus',(.956*s,-.152,1.02),(.055,.034,.077),skin)
    ball('Ala',(.119*s,-1.083,1.007),(.083,.079,.068),skin)
    ball('Nostril',(.096*s,-1.15,.983),(.038,.02,.019),ear)
    def eyePart(n,p,r,m):
        o=ball(n+side,p,r,m,n=40)
        key(o,'eyeBlink'+side,lambda x,y,z,i:(x,y,(z*.035+(1.283-p[2])/r[2])))
    x=s*.383
    eyePart('Sclera',(x,-.823,1.305),(.263,.165,.177),white)
    eyePart('Iris edge',(x*.956,-.968,1.305),(.135,.032,.141),lash)
    eyePart('Iris',(x*.956,-.983,1.3),(.117,.024,.125),iris)
    eyePart('Pupil',(x*.956,-1.002,1.31),(.08,.017,.093),pupil)
    eyePart('Glint',(x*.956-.037,-1.022,1.357),(.032,.012,.032),light)
    eyePart('Glint small',(x*.956+.048,-1.018,1.28),(.013,.009,.013),light)
    lid=sweep('Lid'+side,[(.144*s,-.911,1.3),(.25*s,-.99,1.53),(.535*s,-.935,1.53),(.658*s,-.765,1.29)],[.003,.027,.033,.003],lash)
    key(lid,'eyeBlink'+side,lambda x,y,z,i:(x,y-.052,1.282-(z-1.3)*.13))
    brow=sweep('Brow'+side,[(.131*s,-.966,1.622),(.286*s,-.967,1.675),(.536*s,-.845,1.77),(.712*s,-.677,1.54)],[.021,.109,.075,.004],hair,.6)
    key(brow,'browInnerUp',lambda x,y,z,i:(x,y+.01,z+.125*(1-abs(x))))
    key(brow,'browDown'+side,lambda x,y,z,i:(x,y,z-.123*(1-abs(x))))
# Swept side part with overlapping curved locks.
ball('Crown',(0,.143,2.014),(1.018,.954,.802),hair)
for s in (-1,1):
    sweep('Temple',[(s*.915,-.174,1.35),(s*.973,-.283,1.84),(s*.83,-.484,2.19),(s*.532,-.56,2.44)],[.032,.153,.187,.178],hair,1.45)
for i in range(7):
    u=i/6
    sweep('Quiff',[(.653,-.63+.43*u,2.24+.29*u),(.16,-1.091+.68*u,2.13+.76*u),(-.72,-.992+.7*u,2.02+.904*u),(-.985,-.182+.326*u,1.84+.51*u)],[.073,.289,.32,.013],silk if i in (1,4) else hair,1.02)
for i in range(3):
    sweep('Part',[(.576,-.6+i*.14,2.262+.13*i),(.742,-.714+i*.132,2.143+.25*i),(.914,-.485+i*.15,2.12+.196*i),(.99,-.14,1.71+.32*i)],[.076,.155,.178,.008],hair if i!=1 else silk)
lathe("Neck",[(-.96,.56,.46,.08),(-.55,.41,.42,.08),(.01,.375,.402,.09),(.52,.525,.5,.09)],skin)
lathe("Jacket",[(-2.34,.01,.01,0),(-2.32,1.64,.74,0),(-1.47,1.79,.77,0),(-1.03,1.698,.717,.01),(-.771,1.473,.649,.01),(-.606,.83,.563,0),(-.43,.51,.456,0),(-.432,.36,.32,0)],teal)
lathe("Collar",[(-.71,.71,.641,0),(-.46,.548,.547,0),(-.285,.5,.476,0),(-.282,.414,.42,0),(-.63,.414,.42,0)],trim)
for s in (-1,1):
    sweep('Piping',[(s*.51,-.19,-.389),(s*.324,-.64,-.544),(s*.183,-.709,-.72),(0,-.706,-.972)],[.015,.022,.021,.012],gold,parent=None)
for i in range(3):
    ball('Snap',(0,-.704-.026*i,-.969-.22*i),(.046,.034,.046),gold,None)
for i,h in enumerate([.077,.155,.212,.125,.073]):
    ball('Echo pin',(.735+i*.061,-.651+i*.014,-1.103),(.017,.021,h*.5),gold,None)
# Rotate around base of neck, keeping the root transform available to Unity.
for o in sc.objects:
    if o.parent==head:o.location.z-=.24
head.location.z=.24
sc.render.engine='CYCLES';sc.cycles.samples=5;sc.cycles.use_denoising=True
sc.render.resolution_x=512;sc.render.resolution_y=512;sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'
sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast'
sc.world.color=(.088,.245,.248);sc.world.use_nodes=True;sc.world.node_tree.nodes.get("Background").inputs[0].default_value=(.085,.23,.23,1)
def aim(o,target):o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
b.ops.object.camera_add(location=(.68,-9.8,1.45));sc.camera=b.context.object;sc.camera.data.lens=66;aim(sc.camera,(0,0,.817))
for pos,power,size,tint in [((-3,-4,5),425,4,(1,.81,.68)),((3,-3,2),225,3,(.78,.88,1)),((2,2,4),660,2,(1,.73,.47))]:
    b.ops.object.light_add(type='AREA',location=pos)
    o=b.context.object;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.data.color=tint;aim(o,(0,0,1))
b.ops.object.select_all(action='DESELECT')
for o in sc.objects:
    o.select_set(o.type in ('MESH','EMPTY'))
b.context.view_layer.objects.active=face
print("KEYS",list(face.data.shape_keys.key_blocks.keys()))
b.ops.export_scene.gltf(filepath=str(dest/'iman.glb'),export_format='GLB',use_selection=True,export_animations=False,export_morph=True,export_morph_normal=True)
b.ops.export_scene.fbx(filepath=str(root/'unity/Assets/AIAvatar/Models/Iman.fbx'),use_selection=True,use_mesh_modifiers=False,add_leaf_bones=False,bake_anim=False,global_scale=1)
sc.render.filepath=str(dest/'iman.png')
sc.frame_set(1);b.context.view_layer.update()
sc.render.fps=30
track=json.loads((root/'avatar/mentor.json').read_text())['visemes']
shapes='- aa aa O E RR E U O aa O I aa RR nn SS CH TH FF DD kk PP'.split()
with wave.open(str(root/'avatar/mentor.wav')) as wav:
    sc.frame_end=ceil(30*wav.getnframes()/wav.getframerate())
sound=sc.sequence_editor_create().strips.new_sound('Mentor example',str(root/'avatar/mentor.wav'),1,1)
sound.sound.pack()
sc.render.use_sequencer=False
for o in sc.objects:
    if o.type!='MESH' or not o.data.shape_keys: continue
    for k in list(o.data.shape_keys.key_blocks)[1:]:
        def set_key(t,value):
            k.value=value;k.keyframe_insert(data_path='value',frame=1+30*t)
        set_key(0,0)
        if k.name.startswith('viseme_'):
            for v in track:
                if 'viseme_'+shapes[v['id']]!=k.name:continue
                t=v['startMs']/1000;d=v['durationMs']/1000
                set_key(max(0,t-.035),0);set_key(t+.007,.95)
                set_key(t+d*.72,.91);set_key(t+d+.018,0)
        elif k.name.startswith('eyeBlink'):
            for t in (.79,3.61):
                set_key(t,0);set_key(t+.062,1);set_key(t+.165,0)
        elif k.name=='browInnerUp':
            set_key(.42,.52);set_key(1.16,.06);set_key(2.75,.57);set_key(4.41,.12)
        elif k.name=='mouthSmile':
            set_key(.32,.22);set_key(1.18,0);set_key(4,0);set_key(4.62,.39)
for frame in range(1,sc.frame_end+1,10):
    head.rotation_euler=(.045*sin(frame*.135),.028*cos(frame*.067),.079*sin(frame*.053))
    head.keyframe_insert(data_path='rotation_euler',frame=frame)
sc.frame_set(1)
b.ops.object.select_all(action='DESELECT');face.select_set(True);b.context.view_layer.objects.active=face
for area in b.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.shading.color_type='MATERIAL'
        area.spaces.active.overlay.show_overlays=False
sc.render.filepath='//renders/Iman-'
b.context.preferences.filepaths.save_version=0
b.ops.wm.save_as_mainfile(filepath=str(root/'avatar/Iman.blend'))

b.ops.wm.open_mainfile(filepath=str(root/'avatar/Iman.blend'))
sc=b.context.scene
sc.render.filepath=str(dest/'iman.png')
sc.cycles.samples=10
b.ops.render.render(write_still=True)
