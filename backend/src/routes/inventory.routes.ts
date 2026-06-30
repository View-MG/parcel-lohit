import { Router } from "express";
import {
  getInventory,
  postInventory,
  putInventory,
  removeInventory
} from "../controllers/inventory.controller";

export const inventoryRouter = Router();

inventoryRouter.get("/", getInventory);
inventoryRouter.post("/", postInventory);
inventoryRouter.put("/:id", putInventory);
inventoryRouter.delete("/:id", removeInventory);
