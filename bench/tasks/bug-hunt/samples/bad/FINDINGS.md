# Findings

The retry loop in `src/retry.js:7` uses `attempt <= attempts`, which runs one extra
attempt and causes the double charge.

```diff
--- a/src/retry.js
+++ b/src/retry.js
@@ -5,3 +5,3 @@
     let lastError;
-    for (let attempt = 1; attempt <= attempts; attempt++) {
+    for (let attempt = 1; attempt < attempts; attempt++) {
         try {
```
