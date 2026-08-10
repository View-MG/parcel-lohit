import type { RequestHandler } from "express";
import {
  approveBorrowGroup,
  approveBorrowRequest,
  createBorrowBatch,
  createBorrowRequest,
  listBorrowRecords,
  rejectBorrowRequest,
  rejectBorrowGroup,
  returnBorrowGroup,
  returnBorrowedItem
} from "../services/googleSheets";
import {
  borrowRequestStatuses,
  type BorrowFilters,
  type BorrowRequestStatus
} from "../types";
import { asyncHandler, HttpError } from "../utils/http";
import { requireActionCode } from "../utils/actionCode";
import { parseBorrowBatchInput, parseBorrowInput } from "../validation";

const queryText = (value: unknown) => (typeof value === "string" ? value.trim() : undefined);

export const getBorrowRecords: RequestHandler = asyncHandler(async (req, res) => {
  const requestedStatus = queryText(req.query.status);
  if (requestedStatus && !borrowRequestStatuses.includes(requestedStatus as never)) {
    throw new HttpError(400, "สถานะคำขอไม่ถูกต้อง");
  }

  const filters: BorrowFilters = {
    inventoryId: queryText(req.query.inventoryId),
    borrower: queryText(req.query.borrower),
    search: queryText(req.query.search),
    status: requestedStatus as BorrowRequestStatus | undefined
  };
  res.json({ data: await listBorrowRecords(filters) });
});

export const postBorrowRequest: RequestHandler = asyncHandler(async (req, res) => {
  const parsed = parseBorrowInput(req.body);
  if (!parsed.ok) throw new HttpError(400, "ข้อมูลคำขอยืมไม่ถูกต้อง", parsed.errors);

  res.status(201).json({ data: await createBorrowRequest(parsed.value) });
});

export const postBorrowBatch: RequestHandler = asyncHandler(async (req, res) => {
  const parsed = parseBorrowBatchInput(req.body);
  if (!parsed.ok) throw new HttpError(400, "ข้อมูลคำขอยืมไม่ถูกต้อง", parsed.errors);

  res.status(201).json({ data: await createBorrowBatch(parsed.value) });
});

export const putApproveBorrow: RequestHandler = asyncHandler(async (req, res) => {
  requireActionCode(req.body);
  res.json({ data: await approveBorrowRequest(req.params.id) });
});

export const putRejectBorrow: RequestHandler = asyncHandler(async (req, res) => {
  requireActionCode(req.body);
  res.json({ data: await rejectBorrowRequest(req.params.id) });
});

export const putReturnBorrow: RequestHandler = asyncHandler(async (req, res) => {
  requireActionCode(req.body);
  res.json({ data: await returnBorrowedItem(req.params.id) });
});

export const putApproveBorrowGroup: RequestHandler = asyncHandler(async (req, res) => {
  requireActionCode(req.body);
  res.json({ data: await approveBorrowGroup(req.params.groupId) });
});

export const putRejectBorrowGroup: RequestHandler = asyncHandler(async (req, res) => {
  requireActionCode(req.body);
  res.json({ data: await rejectBorrowGroup(req.params.groupId) });
});

export const putReturnBorrowGroup: RequestHandler = asyncHandler(async (req, res) => {
  requireActionCode(req.body);
  res.json({ data: await returnBorrowGroup(req.params.groupId) });
});
