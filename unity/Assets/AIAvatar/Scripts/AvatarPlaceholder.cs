using UnityEngine;

namespace EchoSelf.UnityAvatar
{
    // Only used by the isolated test prefab. The model builder never adds this component.
    [DefaultExecutionOrder(-200)]
    public class AvatarPlaceholder : MonoBehaviour
    {
        public string server="http://127.0.0.1:3000";
        public AvatarNetworkController.Voice voice;
        Material accent;
        Transform Ball(string label,Transform parent,Vector3 p,Vector3 size,bool dark=false)
        {
            var part=GameObject.CreatePrimitive(PrimitiveType.Sphere);
            Destroy(part.GetComponent<Collider>());
            part.name=label;
            part.transform.SetParent(parent,false);
            part.transform.localPosition=p;
            part.transform.localScale=size;
            if(dark) {
                var renderer=part.GetComponent<Renderer>();
                if(!accent) { accent=renderer.material; accent.color=new Color(.05f,.15f,.17f); }
                renderer.sharedMaterial=accent;
            }
            return part.transform;
        }
        void Awake()
        {
            var head=new GameObject("Placeholder head").transform;
            head.SetParent(transform,false);
            head.localPosition=Vector3.up*1.55f;
            Ball("Head",head,Vector3.zero,new Vector3(.39f,.48f,.38f));
            Ball("Shoulders",transform,Vector3.up*1.1f,new Vector3(.8f,.54f,.39f),true);
            var face=gameObject.AddComponent<FacialAnimationController>();
            face.leftEye=Ball("Left",head,Vector3.zero,Vector3.one*.03f,true);
            face.rightEye=Ball("Right",head,Vector3.zero,Vector3.one*.03f,true);
            face.mouth=Ball("Mouth",head,new Vector3(0,-.075f,.176f),Vector3.one*.03f,true);
            gameObject.AddComponent<AIAvatarController>().placeholderHead=head;
            var api=gameObject.AddComponent<AvatarNetworkController>();
            api.server=server; api.voice=voice;
            gameObject.AddComponent<AvatarHarness>();
        }
        void OnDestroy() { if(accent) Destroy(accent); }
    }
}
