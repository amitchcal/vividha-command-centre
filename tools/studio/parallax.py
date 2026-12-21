# 2.5D depth parallax for a still scene: near objects drift more than the background, plus a slow push-in.
import cv2, numpy as np
def prep(img, depth16, W=1080, H=1920):
    img = cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA)
    d = cv2.resize(depth16, (W, H)).astype(np.float32) / 65535
    d = cv2.GaussianBlur(d, (0, 0), 9)                    # soften edges so layers don't tear
    X, Y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    return img, d, X, Y
def frame(img, d, X, Y, p, dirn=1, amp=0.022, zoom=(1.06, 1.12)):
    H, W = d.shape
    z = zoom[0] + (zoom[1] - zoom[0]) * p                 # push-in
    sx = dirn * amp * W * (p - 0.5)                       # sideways camera move
    sy = -0.4 * amp * H * 0.35 * (p - 0.5)
    k = d - 0.35                                          # near (>0) moves against the camera, far follows slightly
    mx = (X - W / 2) / z + W / 2 - sx * k
    my = (Y - H * 0.55) / z + H * 0.55 - sy * k
    return cv2.remap(img, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
