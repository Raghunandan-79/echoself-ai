import unittest
from unittest.mock import patch

import numpy as np

import live_mouth as mouth


class MouthFrames(unittest.TestCase):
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
