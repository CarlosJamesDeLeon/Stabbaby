package com.stabbaby.controller;

import com.stabbaby.model.Booking;
import com.stabbaby.model.SmsReminderStatus;
import com.stabbaby.repository.BookingRepository;
import com.stabbaby.service.SmsService;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class BookingControllerTest {

    @Test
    void savesBeforeSendingAndReturnsSuccessWhenSmsFails() throws SmsService.SmsException {
        BookingRepository bookings = mock(BookingRepository.class);
        SmsService sms = mock(SmsService.class);
        BookingController controller = new BookingController(bookings, sms, true);
        when(bookings.save(any(Booking.class))).thenAnswer(call -> call.getArgument(0));
        when(sms.sendSms(anyString(), anyString()))
                .thenThrow(new SmsService.SmsException(SmsReminderStatus.FAILED, "Test failure"));

        var response = controller.create(new BookingController.BookingRequest(
                "Test Customer", "09171234567", LocalDate.of(2030, 1, 2), "1PM", "ear", null));

        assertTrue(response.success());
        var calls = inOrder(bookings, sms);
        calls.verify(bookings).save(any(Booking.class));
        calls.verify(sms).sendSms(eq("09171234567"), eq(
                "Stabbaby received your booking request for 2030-01-02 at 1PM (Manila time). Ref: "
                        + response.data().get(0).referenceCode() + "."));
    }
}
