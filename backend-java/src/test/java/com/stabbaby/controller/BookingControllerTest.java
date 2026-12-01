package com.stabbaby.controller;

import com.stabbaby.dto.BookingRequest;
import com.stabbaby.dto.BookingResponse;
import com.stabbaby.model.SmsReminderStatus;
import com.stabbaby.service.BookingService;
import com.stabbaby.service.SmsService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class BookingControllerTest {

    @Test
    void savesBeforeSendingAndReturnsCreatedWhenSmsFails() throws SmsService.SmsException {
        BookingService bookingService = mock(BookingService.class);
        SmsService sms = mock(SmsService.class);
        BookingController controller = new BookingController(bookingService, sms, true);

        BookingRequest request = new BookingRequest(
                "Test Customer", "09171234567", null, LocalDate.of(2030, 1, 2), "1PM", "ear", null);
        BookingResponse saved = new BookingResponse(
                "SB-ABC123", "Test Customer", "09171234567", null,
                LocalDate.of(2030, 1, 2), "1PM", "ear", null, "PENDING", LocalDateTime.now());

        when(bookingService.createBooking(any(BookingRequest.class))).thenReturn(saved);
        when(sms.sendSms(anyString(), anyString()))
                .thenThrow(new SmsService.SmsException(SmsReminderStatus.FAILED, "Test failure"));

        var response = controller.create(request);

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertEquals(saved, response.getBody());
        var calls = inOrder(bookingService, sms);
        calls.verify(bookingService).createBooking(request);
        calls.verify(sms).sendSms(eq("09171234567"), eq(
                "Stabbaby received your booking request for 2030-01-02 at 1PM (Manila time). Ref: SB-ABC123."));
    }
}
