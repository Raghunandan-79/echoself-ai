Shader "EchoSelf/DigitalHumanHair"
{
    Properties
    {
        _Color ("Hair Tint", Color) = (0.14, 0.12, 0.11, 1)
        _MainTex ("Hair Card Albedo + Alpha", 2D) = "white" {}
        _Cutoff ("Alpha Cutout", Range(0.05, 0.9)) = 0.38
        _SpecColor1 ("Primary Specular", Color) = (0.45, 0.40, 0.36, 1)
        _Shininess ("Anisotropic Gloss", Range(0.05, 1.0)) = 0.42
    }
    SubShader
    {
        Tags { "Queue"="AlphaTest" "IgnoreProjector"="True" "RenderType"="TransparentCutout" }
        Cull Off
        LOD 250

        CGPROGRAM
        #pragma surface surf BlinnPhong alphatest:_Cutoff fullforwardshadows
        #pragma target 3.0

        sampler2D _MainTex;
        fixed4 _Color;
        fixed4 _SpecColor1;
        half _Shininess;

        struct Input
        {
            float2 uv_MainTex;
        };

        void surf(Input IN, inout SurfaceOutput o)
        {
            fixed4 tex = tex2D(_MainTex, IN.uv_MainTex) * _Color;
            o.Albedo = tex.rgb;
            o.Specular = _Shininess;
            o.Gloss = _SpecColor1.r;
            o.Alpha = tex.a;
        }
        ENDCG
    }
    FallBack "Transparent/Cutout/Diffuse"
}
