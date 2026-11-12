package com.siifmart.app;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.webkit.JavascriptInterface;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

public class PosJournalBridge extends SQLiteOpenHelper {
    private static final String DB_NAME = "siifmart_pos_journal.db";
    private static final int DB_VERSION = 1;
    private static final String GENESIS_HASH = "0000000000000000000000000000000000000000000000000000000000000000";

    public PosJournalBridge(Context context) {
        super(context.getApplicationContext(), DB_NAME, null, DB_VERSION);
    }

    @Override
    public void onConfigure(SQLiteDatabase db) {
        super.onConfigure(db);
        db.enableWriteAheadLogging();
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS journal_entries (" +
            "seq INTEGER PRIMARY KEY AUTOINCREMENT, " +
            "timestamp TEXT NOT NULL, " +
            "event_type TEXT NOT NULL, " +
            "operation_id TEXT NOT NULL, " +
            "prev_hash TEXT NOT NULL, " +
            "entry_hash TEXT NOT NULL, " +
            "payload_json TEXT)"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_journal_op_id ON journal_entries (operation_id, seq)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        // Forward-compatible WAL schema
    }

    private static String sha256Hex(String input) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder(hash.length * 2);
        for (byte b : hash) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    private static String nowIso() {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        return fmt.format(new Date());
    }

    @JavascriptInterface
    public synchronized String append(String eventType, String operationId, String payloadJson) {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            String prevHash = GENESIS_HASH;
            try (Cursor cursor = db.rawQuery("SELECT entry_hash FROM journal_entries ORDER BY seq DESC LIMIT 1", null)) {
                if (cursor.moveToFirst()) {
                    prevHash = cursor.getString(0);
                }
            }

            String timestamp = nowIso();
            String safePayload = (payloadJson != null && !payloadJson.trim().isEmpty()) ? payloadJson : "null";
            String hashMaterial = timestamp + "|" + eventType + "|" + operationId + "|" + prevHash + "|" + safePayload;
            String entryHash = sha256Hex(hashMaterial);

            ContentValues values = new ContentValues();
            values.put("timestamp", timestamp);
            values.put("event_type", eventType);
            values.put("operation_id", operationId);
            values.put("prev_hash", prevHash);
            values.put("entry_hash", entryHash);
            values.put("payload_json", safePayload);
            long seq = db.insertOrThrow("journal_entries", null, values);

            db.setTransactionSuccessful();
            return new JSONObject()
                .put("ok", true)
                .put("seq", seq)
                .put("entryHash", entryHash)
                .toString();
        } catch (Exception ex) {
            return "{\"ok\":false,\"error\":\"sqlite_append_failed\"}";
        } finally {
            db.endTransaction();
        }
    }

    @JavascriptInterface
    public synchronized String getPending() {
        SQLiteDatabase db = getReadableDatabase();
        Map<String, JSONObject> pending = new LinkedHashMap<>();
        boolean validChain = true;
        int corruptedLines = 0;
        String expectedPrevHash = GENESIS_HASH;

        try (Cursor cursor = db.rawQuery(
            "SELECT timestamp, event_type, operation_id, prev_hash, entry_hash, payload_json FROM journal_entries ORDER BY seq ASC",
            null
        )) {
            while (cursor.moveToNext()) {
                String timestamp = cursor.getString(0);
                String eventType = cursor.getString(1);
                String opId = cursor.getString(2);
                String prevHash = cursor.getString(3);
                String entryHash = cursor.getString(4);
                String payloadJson = cursor.getString(5);

                String safePayload = (payloadJson != null && !payloadJson.trim().isEmpty()) ? payloadJson : "null";
                String expectedHash = sha256Hex(timestamp + "|" + eventType + "|" + opId + "|" + prevHash + "|" + safePayload);
                if (!expectedPrevHash.equals(prevHash) || !expectedHash.equals(entryHash)) {
                    validChain = false;
                }
                expectedPrevHash = entryHash;

                if ("ENQUEUED".equals(eventType)) {
                    JSONObject item = new JSONObject();
                    item.put("operationId", opId);
                    item.put("timestamp", timestamp);
                    item.put("payload", "null".equals(safePayload) ? JSONObject.NULL : new JSONObject(safePayload));
                    pending.put(opId, item);
                } else if ("SYNCED".equals(eventType)) {
                    pending.remove(opId);
                } else if (("FAILED".equals(eventType) || "PRICE_VARIANCE".equals(eventType)) && pending.containsKey(opId)) {
                    JSONObject errObj = new JSONObject(safePayload);
                    pending.get(opId).put("lastError", errObj.optString("error", ""));
                }
            }
        } catch (Exception ex) {
            validChain = false;
            corruptedLines++;
        }

        try {
            JSONArray ops = new JSONArray();
            for (JSONObject item : pending.values()) {
                ops.put(item);
            }
            return new JSONObject()
                .put("validChain", validChain)
                .put("corruptedLines", corruptedLines)
                .put("pendingOperations", ops)
                .toString();
        } catch (Exception ex) {
            return "{\"validChain\":false,\"corruptedLines\":1,\"pendingOperations\":[]}";
        }
    }
}
