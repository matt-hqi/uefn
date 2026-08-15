const express = require("express");
const path = require("path");
const apiRoutes = require("./routes/api");

const app = express();
const PORT = process.env.PORT || 3000;

app.use("/api", apiRoutes);

// Static site (index.html, css/, js/, assets/)
app.use(express.static(path.join(__dirname), { extensions: ["html"] }));

// SPA fallback — same behaviour as the old Netlify redirect rule, keeps
// deep links (?vip=..., etc.) working without a 404.
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.listen(PORT, () => {
  console.log(`Smizox UEFN listening on port ${PORT}`);
});
