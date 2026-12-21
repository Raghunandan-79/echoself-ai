using UnityEngine;
using UnityEngine.Networking;
using System;
using System.Collections;
using System.Collections.Generic;
using System.Net.WebSockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace EchoSelf.UnityAvatar
{
    /// <summary>
    /// Connects the Unity avatar to the existing EchoSelf backend over HTTP (/api/mentor,
    /// /api/avatar/conversation) or optional real-time WebSocket streaming, keeping all API keys on the server.
    /// </summary>
    [RequireComponent(typeof(AIAvatarController))]
    public class AvatarNetworkController : MonoBehaviour
    {
        public enum BackendMode { MentorHttp, EchoSelfAvatarHttp, WebSocketStream }
        public enum Voice { preset_kabir, preset_meera }

        public BackendMode backendMode = BackendMode.MentorHttp;
        public string server = "http://127.0.0.1:3000";
        public string webSocketUrl = "ws://127.0.0.1:3000/ws/avatar";
        public string avatarId = "av_companion_01";
        public Voice voice;

        public string Status { get; private set; } = "Ready";
        public string Reply { get; private set; } = "";
        public bool IsConnected => backendMode != BackendMode.WebSocketStream || (ws != null && ws.State == WebSocketState.Open);

        [Serializable] class Turn { public string role, content; }
        [Serializable] class Query
        {
            public string role = "project", question;
            public string[] brief = { "", "", "", "" };
            public Turn[] history;
        }
        [Serializable] class Speech { public string id, text; }
        [Serializable] class Result { public string reply = ""; public AvatarCommand command = null; }
        [Serializable] class AvatarConvReq
        {
            public string avatarId, message;
            public bool renderVideo = false;
        }
        [Serializable] class AvatarConvMsg { public string text, audioUrl; }
        [Serializable] class AvatarConvResp
        {
            public bool ok;
            public string error;
            public AvatarConvMsg assistantMessage;
        }

        readonly List<Turn> history = new List<Turn>();
        readonly Queue<AvatarCommand> wsInbox = new Queue<AvatarCommand>();
        UnityWebRequest active;
        AudioClip owned;
        AIAvatarController avatar;
        ClientWebSocket ws;
        CancellationTokenSource wsCts;

        void Awake()
        {
            avatar = GetComponent<AIAvatarController>();
        }

        void Update()
        {
            AvatarCommand incoming = null;
            lock (wsInbox)
            {
                if (wsInbox.Count > 0) incoming = wsInbox.Dequeue();
            }
            if (incoming != null)
            {
                StartCoroutine(ExecuteCommandClip(incoming));
            }
        }

        void OnDisable()
        {
            Cancel();
            DisconnectWebSocket();
        }

        public void Cancel()
        {
            if (active != null) active.Abort();
            StopAllCoroutines();
            active = null;
            if (avatar) avatar.Interrupt();
            if (owned) Destroy(owned);
            owned = null;
            Status = "Stopped";
        }

        public void ClearConversation()
        {
            Cancel();
            history.Clear();
            Reply = "";
        }

        public async void ConnectWebSocket()
        {
            DisconnectWebSocket();
            if (!Uri.TryCreate(webSocketUrl, UriKind.Absolute, out var uri) || (uri.Scheme != "ws" && uri.Scheme != "wss"))
            {
                Status = "Invalid WebSocket URL";
                return;
            }
            try
            {
                ws = new ClientWebSocket();
                wsCts = new CancellationTokenSource();
                Status = "Connecting WebSocket...";
                await ws.ConnectAsync(uri, wsCts.Token);
                Status = "WebSocket Connected";
                _ = ReceiveWebSocketLoop(wsCts.Token);
            }
            catch (Exception ex)
            {
                Status = "WebSocket error: " + ex.Message;
            }
        }

        public void DisconnectWebSocket()
        {
            try { wsCts?.Cancel(); } catch { }
            try { ws?.Dispose(); } catch { }
            ws = null;
            wsCts = null;
        }

        async Task ReceiveWebSocketLoop(CancellationToken ct)
        {
            var buf = new byte[16384];
            var sb = new StringBuilder();
            while (ws != null && ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
            {
                try
                {
                    var res = await ws.ReceiveAsync(new ArraySegment<byte>(buf), ct);
                    if (res.MessageType == WebSocketMessageType.Close) break;
                    sb.Append(Encoding.UTF8.GetString(buf, 0, res.Count));
                    if (!res.EndOfMessage) continue;

                    string raw = sb.ToString();
                    sb.Clear();
                    var cmd = JsonUtility.FromJson<AvatarCommand>(raw);
                    if (cmd != null)
                    {
                        lock (wsInbox) { wsInbox.Enqueue(cmd); }
                    }
                }
                catch { break; }
            }
        }

        public void Ask(string question)
        {
            Cancel();
            Reply = "";
            if (string.IsNullOrWhiteSpace(question) || question.Length > 1200)
            {
                Status = "Enter 1 to 1200 characters";
                return;
            }
            if (!Uri.TryCreate(server, UriKind.Absolute, out var url) || (url.Scheme != "http" && url.Scheme != "https"))
            {
                Status = "Invalid backend HTTP URL";
                return;
            }
            if (backendMode == BackendMode.WebSocketStream)
            {
                _ = SendWebSocketMessage(question);
                return;
            }

            string origin = url.GetLeftPart(UriPartial.Authority);
            if (backendMode == BackendMode.EchoSelfAvatarHttp)
            {
                StartCoroutine(RequestEchoSelfAvatar(origin, question));
            }
            else
            {
                StartCoroutine(RequestMentor(origin, question));
            }
        }

        async Task SendWebSocketMessage(string text)
        {
            if (ws == null || ws.State != WebSocketState.Open)
            {
                ConnectWebSocket();
                return;
            }
            try
            {
                avatar.SetState("thinking");
                Status = "Streaming...";
                string payload = JsonUtility.ToJson(new AvatarConvReq { avatarId = avatarId, message = text, renderVideo = false });
                await ws.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(payload)), WebSocketMessageType.Text, true, wsCts.Token);
            }
            catch (Exception ex)
            {
                Fail("WebSocket send failed: " + ex.Message);
            }
        }

        static UnityWebRequest Post(string url, object body, bool mentorHeader = true)
        {
            var r = new UnityWebRequest(url, "POST");
            r.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(JsonUtility.ToJson(body)));
            r.downloadHandler = new DownloadHandlerBuffer();
            r.SetRequestHeader("Content-Type", "application/json");
            if (mentorHeader) r.SetRequestHeader("X-Mentor-Call", "1");
            return r;
        }

        IEnumerator Send(UnityWebRequest request)
        {
            active = request;
            request.timeout = 25;
            request.redirectLimit = 0;
            yield return request.SendWebRequest();
            active = null;
        }

        static T Decode<T>(UnityWebRequest r) where T : class
        {
            if (r.result != UnityWebRequest.Result.Success) return null;
            try { return JsonUtility.FromJson<T>(r.downloadHandler.text); }
            catch (ArgumentException) { return null; }
        }

        void Fail(string reason)
        {
            if (avatar) avatar.Interrupt();
            Status = reason;
        }

        IEnumerator RequestEchoSelfAvatar(string origin, string question)
        {
            avatar.SetState("thinking");
            Status = "Thinking";
            AvatarConvResp resp;
            using (var r = Post(origin + "/api/avatar/conversation", new AvatarConvReq { avatarId = avatarId, message = question, renderVideo = false }, false))
            {
                yield return Send(r);
                resp = Decode<AvatarConvResp>(r);
            }
            if (resp == null || !resp.ok || resp.assistantMessage == null || string.IsNullOrWhiteSpace(resp.assistantMessage.audioUrl))
            {
                Fail(resp?.error ?? "EchoSelf avatar endpoint unavailable");
                yield break;
            }
            Reply = resp.assistantMessage.text ?? "";
            var cmd = new AvatarCommand
            {
                text = Reply,
                emotion = Reply.Contains("?") ? "curious" : "happy",
                gesture = "head_nod",
                gaze = "camera",
                animation_state = "speaking",
                audio_reference = resp.assistantMessage.audioUrl
            };
            yield return ExecuteCommandClip(cmd, origin);
        }

        IEnumerator RequestMentor(string origin, string question)
        {
            avatar.SetState("thinking");
            Status = "Thinking";
            using (var r = Post(origin + "/api/mentor", new Query { question = question, history = history.ToArray() }))
            {
                yield return Send(r);
                var answer = Decode<Result>(r);
                if (string.IsNullOrWhiteSpace(answer?.reply)) { Fail("Mentor unavailable"); yield break; }
                Reply = answer.reply;
            }
            if (Reply.Length > 2400) { Fail("Long reply available as text"); yield break; }
            history.Add(new Turn { role = "user", content = question });
            history.Add(new Turn { role = "assistant", content = Reply });
            if (history.Count > 6) history.RemoveRange(0, 2);

            Status = "Preparing speech";
            AvatarCommand cmd;
            using (var r = Post(origin + "/api/mentor/voice", new Speech { id = voice.ToString(), text = Reply }))
            {
                yield return Send(r);
                cmd = Decode<Result>(r)?.command;
                if (cmd == null || !Regex.IsMatch(cmd.audio_reference ?? "", @"^/api/uploads/av_audio_[0-9]+_[0-9a-f]{6}\.wav\z"))
                {
                    Fail("Voice unavailable. Read the reply.");
                    yield break;
                }
            }
            yield return ExecuteCommandClip(cmd, origin);
        }

        IEnumerator ExecuteCommandClip(AvatarCommand cmd, string originOverride = null)
        {
            if (cmd == null) yield break;
            Reply = cmd.text ?? Reply;
            string origin = originOverride;
            if (string.IsNullOrEmpty(origin) && Uri.TryCreate(server, UriKind.Absolute, out var u))
            {
                origin = u.GetLeftPart(UriPartial.Authority);
            }
            if (string.IsNullOrEmpty(cmd.audio_reference))
            {
                avatar.Apply(cmd, null);
                yield break;
            }
            string clipUrl = cmd.audio_reference.StartsWith("http") ? cmd.audio_reference : origin + cmd.audio_reference;
            using (var r = UnityWebRequestMultimedia.GetAudioClip(clipUrl, AudioType.WAV))
            {
                yield return Send(r);
                if (r.result == UnityWebRequest.Result.Success) owned = DownloadHandlerAudioClip.GetContent(r);
                if (!owned || owned.samples == 0) { Fail("Cannot load audio"); yield break; }
            }
            avatar.Apply(cmd, owned);
            Status = "Speaking";
            while (avatar.State == "speaking") yield return null;
            Destroy(owned);
            owned = null;
            Status = "Listening";
        }
    }
}
