import cors from "cors";
import express from "express";
import { env } from "./config/env";
import { errorMiddleware } from "./middleware/error.middleware";
import { borrowRouter } from "./routes/borrow.routes";
import { inventoryRouter } from "./routes/inventory.routes";
import { uploadRouter } from "./routes/upload.routes";

export const app = express();

app.use(cors({ origin: env.corsOrigin }));
// รูป Base64 ขนาด 5 MB จะมีขนาด JSON ราว 6.7 MB
app.use(express.json({ limit: "8mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api/borrow", borrowRouter);
app.use("/api/inventory", inventoryRouter);
app.use("/api/upload", uploadRouter);
app.use(errorMiddleware);

if (require.main === module) {
  app.listen(env.port, () => {
    console.log(`API listening on http://localhost:${env.port}`);
  });
}
