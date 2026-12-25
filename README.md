# 施工照片紀錄表

網站會依 `data/` 的內容自動產生 PDF 和 Word。平常只要從網站的「補傳照片」更新，不用動這裡的檔案。

## 第一次設定
1. Settings → Pages → Source 選 **GitHub Actions**。
2. Actions → 「產生施工照片紀錄表」→ Run workflow。完成後會出現網站網址。
3. 打開 `網址/setup.html`，照步驟產生上傳碼，私下傳給要上傳的人。

## 停用上傳
到 GitHub 的 Settings → Developer settings → Fine-grained tokens 刪除那把金鑰。只換上傳碼不會讓舊碼失效。

## 還原
每次更新都是一筆 commit，誤刪可以從紀錄還原。

## 檔案
- `data/items.json`：編號、紅框、指北、日期與圖上位置
- `data/photos/`：照片
- `data/plan.jpg`：平面圖
- `scripts/build.py`：產生文件的程式
