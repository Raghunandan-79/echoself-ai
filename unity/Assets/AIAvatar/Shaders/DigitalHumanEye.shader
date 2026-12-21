Shader "EchoSelf/DigitalHumanEye"
{
    Properties
    {
        _Color ("Sclera / Iris Tint", Color) = (1, 1, 1, 1)
        _MainTex ("Eye Atlas (sRGB)", 2D) = "white" {}
        _CorneaGloss ("Cornea Wet Smoothness", Range(0.4, 1.0)) = 0.96
        _SpecularStrength ("Cornea Specular", Range(0, 2)) = 1.15
        _WetTint ("Limbus / Tearline Sheen", Color) = (0.92, 0.97, 1.0, 1)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        LOD 250

        CGPROGRAM
        #pragma surface surf BlinnPhong fullforwardshadows
        #pragma target 3.0

        sampler2D _MainTex;
        fixed4 _Color;
        half _CorneaGloss;
        half _SpecularStrength;
        fixed4 _WetTint;

        struct Input
        {
            float2 uv_MainTex;
            float3 viewDir;
        };

        void surf(Input IN, inout SurfaceOutput o)
        {
            fixed4 c = tex2D(_MainTex, IN.uv_MainTex) * _Color;
            half fresnel = pow(1.0 - saturate(dot(normalize(IN.viewDir), o.Normal)), 4.0);
            o.Albedo = c.rgb + fresnel * _WetTint.rgb * 0.14h;
            o.Specular = _CorneaGloss;
            o.Gloss = _SpecularStrength;
            o.Alpha = c.a;
        }
        ENDCG
    }
    FallBack "Standard"
}
