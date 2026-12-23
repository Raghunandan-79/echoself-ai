import unittest
from unittest.mock import patch

import numpy as np

import live_mouth as mouth


class MouthFrames(unittest.TestCase):
    def test_video_emits_one_full_portrait_per_audio_frame(self):
        rms = np.array([0, .08, .06, 0])
        tile = np.zeros((128, 256, 3), dtype=np.uint8)
        with (
            patch.object(mouth, "audio_windows", return_value=(None, rms)),
            patch.object(mouth, "restore_tiles", return_value=iter([tile] * len(rms))),
        ):
            frames = list(mouth._video_frames(None, "kabir", None))
        self.assertEqual(len(frames), len(rms))
        self.assertEqual(frames[1].shape, (mouth.VIDEO_SIZE, mouth.VIDEO_SIZE, 3))
        self.assertEqual(frames[1].dtype, np.uint8)
        self.assertFalse(np.array_equal(frames[0], frames[1]))

    def test_silence_returns_to_portrait(self):
        rms = np.array([0, 0, .1, 0, 0])
        frames = np.zeros((len(rms), 96, 96, 3), np.uint8)
        for name in mouth.PORTRAITS:
            with self.subTest(name=name), patch.object(mouth, "infer", return_value=frames):
                sequence = mouth.tiles(None, name, None, rms)
                restored = list(mouth.restore_tiles(name, sequence))
                self.assertEqual(len(restored), len(rms))
                x, y, *_ = mouth.PORTRAITS[name]
                resting = mouth.portrait(name)[y-52:y+76, x-128:x+128]
                np.testing.assert_array_equal(restored[0], resting)
                # Speech must not bleed into an adjacent silent frame.
                np.testing.assert_array_equal(restored[1], resting)
                np.testing.assert_array_equal(restored[3], resting)
                np.testing.assert_array_equal(restored[-1], resting)
                self.assertFalse(np.array_equal(restored[2], resting))

    def test_pose_banks_match_renderer(self):
        for name in mouth.PORTRAITS:
            grey, _, high, _, _ = mouth.detail_bank(name)
            self.assertEqual(grey.shape, (32, 64, 96))
            self.assertEqual(np.shape(high), (32, 128, 256, 3))

    def test_brief_consonant_closure_uses_the_neural_pose(self):
        activity = np.array([0, .05, 0, .04, 0, 0, .07, 0])
        np.testing.assert_array_equal(mouth.speech_activity(activity),
                                      [False, True, True, True, False, False, True, False])

    def test_restoration_does_not_put_reference_teeth_in_a_closed_mouth(self):
        bank = mouth.detail_bank("kabir")
        grey = np.full((1, 64, 96), 100, dtype=np.uint8)
        grey[0, 31:37, 35:61] = 235
        features = grey[:, 21:48:2, 17:79:2].astype(np.float32)
        high = np.full((1, 128, 256, 3), 100, dtype=np.uint8)
        high[0, 48:70, 80:176] = 235
        predicted = np.full((64, 96, 3), 100, dtype=np.uint8)
        predicted[31:37, 35:61] = 30
        with (
            patch.object(mouth, "detail_bank", return_value=(grey, features, high, *bank[3:])),
            patch.object(mouth.cv2, "calcOpticalFlowFarneback", return_value=np.zeros((64, 96, 2), np.float32)),
        ):
            frame, = mouth.restore_tiles("kabir", [predicted])
        self.assertLess(frame[60, 126].max(), 40)
