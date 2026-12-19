# Flutter mobile scanner (Module 1 field capture, not in the 30% submission)

Planned per the proposal: camera edge detection, 4-point homography skew
correction, Sauvola binarization, multi-page capture and an offline upload
queue. It will upload to the same intake API the web app uses
(`POST /api/v1/investigations/{id}/documents`).
