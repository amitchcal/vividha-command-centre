# Reduce reflections on spectacle lenses using per-frame eye landmarks (600x600 face crop)
import cv2, numpy as np
def lens_mask(e, shape=(600, 600)):
    m = np.zeros(shape, np.float32)
    for k in ("L", "R"):
        p = np.array(e[k], np.float32); p0, p1 = p[0], p[1]
        c = p[:4].mean(0); w = np.linalg.norm(p1 - p0); ang = np.degrees(np.arctan2(*(p1 - p0)[::-1]))
        outer = p0 if k == "L" else p1; d = (outer - c) / max(np.linalg.norm(outer - c), 1)
        cc = c + d * 0.22 * w + np.array([0, 0.10 * w])           # lens sits a little outward and lower than the eye
        cv2.ellipse(m, (int(cc[0]), int(cc[1])), (int(w * 1.02), int(w * 0.66)), ang, 0, 360, 1.0, -1, cv2.LINE_AA)
    return cv2.GaussianBlur(m, (0, 0), 4)
def deglare(img, e, strength=1.0):
    if e is None: return img
    m = lens_mask(e)
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
    L = lab[..., 0]; inside = m > 0.5
    if inside.sum() < 50: return img
    base = np.percentile(L[inside], 52)
    excess = np.clip(L - base - 4, 0, None)                 # brightness added by the reflection
    smooth = cv2.GaussianBlur(excess, (0, 0), 2)
    L2 = L - strength * smooth * m
    # restore a little colour where the haze washed it out
    for ch in (1, 2):
        mean_c = lab[..., ch][inside].mean()
        lab[..., ch] = lab[..., ch] + (mean_c - lab[..., ch]) * 0.25 * m * (smooth > 6)
    lab[..., 0] = L2
    return cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
