# 示意圖

給組員實作時對照的畫面，風格直接沿用網站的 `style.css`。數字都是示意，不是真實資料。

| 圖 | 對應 issue |
|---|---|
| [issue3-crowd-states.png](issue3-crowd-states.png) | #3 網頁讀取即時人數：卡片的四種狀態 |
| [issue5-heatmap.png](issue5-heatmap.png) | #5 時段熱度圖與「何時人少」 |

`index.html` 是產生這兩張圖的原始頁面，裡面的 HTML 結構和 CSS（檔案上方的 `<style>`）可以直接參考或搬進 `style.css`。在專案資料夾執行 `python3 -m http.server 8000` 後打開：

- http://localhost:8000/docs/mockups/
- 只看其中一張：`?only=m3` 或 `?only=m5`
