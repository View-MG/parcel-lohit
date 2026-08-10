import type { RequestHandler } from "express";
import {
  createInventoryItem,
  deleteInventoryItem,
  listInventory,
  updateInventoryItem
} from "../services/googleSheets";
import { parseInventoryInput } from "../validation";
import { asyncHandler, HttpError } from "../utils/http";
import { requireActionCode } from "../utils/actionCode";
import type { InventoryInput } from "../types";

export const getInventory: RequestHandler = asyncHandler(async (_req, res) => {
  res.json({ data: await listInventory() });
});

export const postInventory: RequestHandler = asyncHandler(async (req, res) => {
  const parsed = parseInventoryInput(req.body);
  if (!parsed.ok) throw new HttpError(400, "ข้อมูลพัสดุไม่ถูกต้อง", parsed.errors);

  const item = await createInventoryItem(parsed.value as InventoryInput);
  res.status(201).json({ data: item });
});

export const putInventory: RequestHandler = asyncHandler(async (req, res) => {
  const parsed = parseInventoryInput(req.body, { partial: true });
  if (!parsed.ok) throw new HttpError(400, "ข้อมูลพัสดุไม่ถูกต้อง", parsed.errors);

  const item = await updateInventoryItem(req.params.id, parsed.value);
  res.json({ data: item });
});

export const removeInventory: RequestHandler = asyncHandler(async (req, res) => {
  requireActionCode(req.body);
  await deleteInventoryItem(req.params.id);
  res.status(204).send();
});
