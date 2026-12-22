package com.angels.nimue;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "MileageFile")
public class MileageFilePlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        String month = call.getString("month", "");
        String csv = call.getString("csv", "");
        if (!month.matches("20[0-9]{2}-[0-9]{2}") || !csv.startsWith("Date,Vehicle,") || csv.length() > 2000000) {
            call.reject("Invalid mileage file");
            return;
        }
        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("text/csv")
            .putExtra(Intent.EXTRA_TITLE, "mileage-" + month + ".csv");
        startActivityForResult(call, picker, "selected");
    }

    @ActivityCallback
    private void selected(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null
            || !"content".equals(data.getData().getScheme())) {
            call.reject("Canceled");
            return;
        }
        getBridge().execute(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(data.getData(), "wt")) {
                if (stream == null) throw new java.io.IOException();
                stream.write(call.getString("csv", "").getBytes(StandardCharsets.UTF_8));
            } catch (Exception error) {
                call.reject("Unable to save mileage");
                return;
            }
            call.resolve();
        });
    }
}
