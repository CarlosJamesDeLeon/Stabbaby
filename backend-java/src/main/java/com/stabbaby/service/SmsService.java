package com.stabbaby.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.stabbaby.model.SmsReminderStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;

@Service
public class SmsService {
    private static final String TEXTBEE_URL = "https://api.textbee.dev/api/v1/gateway";

    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10)).build();
    private final ObjectMapper json;
    private final String apiKey;
    private final String deviceId;

    public SmsService(ObjectMapper json, @Value("${textbee.api.key}") String apiKey,
                      @Value("${textbee.device.id}") String deviceId,
                      @Value("${stabbaby.sms.enabled}") boolean enabled) {
        if (enabled && (apiKey.isBlank() || !deviceId.matches("[A-Za-z0-9_-]+"))) {
            throw new IllegalArgumentException("Set TEXTBEE_API_KEY and TEXTBEE_DEVICE_ID to enable reminders");
        }
        this.json = json;
        this.apiKey = apiKey;
        this.deviceId = deviceId;
    }

    public String sendSms(String recipientNumber, String message) throws SmsException {
        if (apiKey.isBlank() || !deviceId.matches("[A-Za-z0-9_-]+")) {
            throw new SmsException(SmsReminderStatus.FAILED, "Textbee credentials are missing");
        }

        String phone = recipientNumber.replaceAll("[^0-9]", "");
        if (phone.matches("09[0-9]{9}")) {
            phone = "63" + phone.substring(1);
        } else if (phone.matches("9[0-9]{9}")) {
            phone = "63" + phone;
        }
        if (!phone.matches("639[0-9]{9}")) {
            throw new SmsException(SmsReminderStatus.FAILED, "Invalid Philippine mobile number");
        }

        try {
            String body = json.writeValueAsString(Map.of(
                    "recipients", List.of("+" + phone), "deviceId", deviceId, "message", message));
            JsonNode data = readResponse(request("/send-sms")
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build());
            if (data.path("success").isBoolean() && !data.path("success").asBoolean()) {
                throw new SmsException(SmsReminderStatus.FAILED, "Textbee did not accept the reminder");
            }
            String id = data.path("smsBatchId").asText();
            if (!id.matches("[A-Za-z0-9_-]+")) {
                throw new SmsException(SmsReminderStatus.UNKNOWN, "Textbee response had no valid batch ID");
            }
            return id;
        } catch (IOException e) {
            throw new SmsException(SmsReminderStatus.UNKNOWN, "Could not verify Textbee acceptance");
        }
    }

    public SmsReminderStatus checkDelivery(String messageId) throws SmsException {
        if (!messageId.matches("[A-Za-z0-9_-]+")) {
            throw new SmsException(SmsReminderStatus.UNKNOWN, "Invalid Textbee message ID");
        }
        try {
            String status = readResponse(request("/devices/" + deviceId + "/sms-batch/" + messageId).GET().build())
                    .path("messages").path(0).path("status").asText();
            if (status.equalsIgnoreCase("delivered")) {
                return SmsReminderStatus.DELIVERED;
            }
            if (status.equalsIgnoreCase("failed") || status.equalsIgnoreCase("undelivered")
                    || status.equalsIgnoreCase("rejected") || status.equalsIgnoreCase("expired")) {
                return SmsReminderStatus.FAILED;
            }
            return SmsReminderStatus.ACCEPTED;
        } catch (IOException e) {
            throw new SmsException(SmsReminderStatus.UNKNOWN, "Could not read Textbee delivery status");
        }
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create(TEXTBEE_URL + path))
                .timeout(Duration.ofSeconds(20))
                .header("x-api-key", apiKey)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json");
    }

    private JsonNode readResponse(HttpRequest request) throws IOException, SmsException {
        HttpResponse<String> response;
        try {
            response = client.send(request, HttpResponse.BodyHandlers.ofString());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new SmsException(SmsReminderStatus.UNKNOWN, "Textbee request was interrupted");
        }
        int code = response.statusCode();
        if (code == 429) {
            throw new SmsException(SmsReminderStatus.RETRY, "Textbee rate limit reached");
        }
        if (code == 400 || code == 401 || code == 403 || code == 422) {
            throw new SmsException(SmsReminderStatus.FAILED, "Textbee rejected the request (HTTP " + code + ")");
        }
        if (code < 200 || code >= 300) {
            throw new SmsException(SmsReminderStatus.UNKNOWN, "Unexpected Textbee HTTP status " + code);
        }
        JsonNode result = json.readTree(response.body());
        if (result == null || !result.path("data").isObject()) {
            throw new SmsException(SmsReminderStatus.UNKNOWN, "Unexpected Textbee response");
        }
        return result.path("data");
    }

    public static class SmsException extends Exception {
        private final SmsReminderStatus status;

        public SmsException(SmsReminderStatus status, String message) {
            super(message);
            this.status = status;
        }

        public SmsReminderStatus getStatus() {
            return status;
        }
    }
}
