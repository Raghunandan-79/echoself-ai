using System;
using System.Text;
using System.Threading.Tasks;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

class MentorOcr {
    static void Main() {
        Console.OutputEncoding = new UTF8Encoding(false);
        Read();
    }
    static T Wait<T>(Windows.Foundation.IAsyncOperation<T> job) { while (job.Status == Windows.Foundation.AsyncStatus.Started) System.Threading.Thread.Sleep(8); return job.GetResults(); } static void Read() {
        using (var stream = new InMemoryRandomAccessStream())
        using (var writer = new DataWriter(stream)) {
            writer.WriteBytes(Convert.FromBase64String(Console.In.ReadToEnd()));
            Wait<uint>(writer.StoreAsync());
            stream.Seek(0);
            var decoder = Wait<BitmapDecoder>(BitmapDecoder.CreateAsync(stream));
            if (decoder.PixelWidth > 2000 || decoder.PixelHeight > 2000) return;
            using (var bitmap = Wait<SoftwareBitmap>(decoder.GetSoftwareBitmapAsync())) {
                var engine = OcrEngine.TryCreateFromUserProfileLanguages();
                if (engine != null) Console.Write((Wait<OcrResult>(engine.RecognizeAsync(bitmap))).Text);
            }
        }
    }
}


