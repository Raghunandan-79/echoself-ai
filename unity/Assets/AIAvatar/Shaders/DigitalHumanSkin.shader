Shader "EchoSelf/DigitalHumanSkin"
{
    Properties
    {
        _Color ("Skin Tint", Color) = (1, 0.94, 0.90, 1)
        _MainTex ("Base Color (sRGB)", 2D) = "white" {}
        _BumpMap ("Tangent Normal Map", 2D) = "bump" {}
        _BumpScale ("Normal Scale", Range(0, 2)) = 1.0
        _DetailNormal ("Micro Pore Detail Normal", 2D) = "bump" {}
        _DetailTiling ("Detail Tiling", Float) = 18.0
        _DetailScale ("Detail Scale", Range(0, 1.5)) = 0.35
        _MetallicGlossMap ("Smoothness / AO Pack", 2D) = "white" {}
        _Glossiness ("Skin Smoothness", Range(0, 1)) = 0.36
        _SSSColor ("Subsurface Scatter Tint", Color) = (0.85, 0.25, 0.16, 1)
        _SSSStrength ("Subsurface Wrap Strength", Range(0, 1.5)) = 0.48
        _RimFresnel ("Micro Peach-Fuzz Fresnel", Range(0, 1)) = 0.18
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" }
        LOD 300

        CGPROGRAM
        #pragma surface surf SkinSSS fullforwardshadows
        #pragma target 3.0

        sampler2D _MainTex;
        sampler2D _BumpMap;
        sampler2D _DetailNormal;
        sampler2D _MetallicGlossMap;
        fixed4 _Color;
        half _BumpScale;
        float _DetailTiling;
        half _DetailScale;
        half _Glossiness;
        fixed4 _SSSColor;
        half _SSSStrength;
        half _RimFresnel;

        struct Input
        {
            float2 uv_MainTex;
            float2 uv_BumpMap;
            float3 viewDir;
        };

        half4 LightingSkinSSS(SurfaceOutput s, half3 lightDir, half3 viewDir, half atten)
        {
            half NdotL = dot(s.Normal, lightDir);
            half wrapL = saturate((NdotL + 0.35) / 1.35);
            half sssBand = pow(saturate(1.0 - abs(NdotL)), 2.2) * _SSSStrength;

            half3 h = normalize(lightDir + viewDir);
            half ndh = max(0, dot(s.Normal, h));
            half specPow = exp2(s.Specular * 9.0 + 1.0);
            half spec = pow(ndh, specPow) * s.Gloss * 0.28;

            half3 diff = s.Albedo * _LightColor0.rgb * (wrapL * atten);
            half3 scatter = s.Albedo * _SSSColor.rgb * _LightColor0.rgb * (sssBand * atten);
            half4 c;
            c.rgb = diff + scatter + _LightColor0.rgb * spec * atten;
            c.a = s.Alpha;
            return c;
        }

        void surf(Input IN, inout SurfaceOutput o)
        {
            fixed4 tex = tex2D(_MainTex, IN.uv_MainTex) * _Color;
            half3 nBase = UnpackScaleNormal(tex2D(_BumpMap, IN.uv_BumpMap), _BumpScale);
            half3 nDetail = UnpackScaleNormal(tex2D(_DetailNormal, IN.uv_MainTex * _DetailTiling), _DetailScale);
            o.Normal = normalize(half3(nBase.xy + nDetail.xy, nBase.z * nDetail.z));

            fixed4 pack = tex2D(_MetallicGlossMap, IN.uv_MainTex);
            half fresnel = pow(1.0 - saturate(dot(normalize(IN.viewDir), o.Normal)), 3.5);
            o.Albedo = tex.rgb * lerp(0.55h, 1.0h, pack.g) + fresnel * _RimFresnel * 0.12h;
            o.Specular = _Glossiness * pack.a;
            o.Gloss = _Glossiness * pack.a;
            o.Alpha = tex.a;
        }
        ENDCG
    }
    FallBack "Standard"
}
