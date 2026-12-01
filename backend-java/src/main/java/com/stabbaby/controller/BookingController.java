package com.stabbaby.controller;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.stabbaby.model.Booking;
import com.stabbaby.repository.BookingRepository;
import com.stabbaby.service.SmsService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/bookings")
public class BookingController {

    private static final Logger log = LoggerFactory.getLogger(BookingController.class);
    private final BookingRepository bookings;
    private final SmsService sms;
    private final boolean smsEnabled;

    public BookingController(BookingRepository bookings, SmsService sms,
                             @Value("${stabbaby.sms.enabled}") boolean smsEnabled) {
        this.bookings = bookings;
        this.sms = sms;
        this.smsEnabled = smsEnabled;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public BookingResponse create(@Valid @RequestBody BookingRequest request) {
        Booking booking = new Booking();
        booking.setReferenceCode(UUID.randomUUID().toString().replace("-", "").substring(0, 20));
        booking.setFullName(request.fullName().trim());
        booking.setContactNumber(request.contactNumber().trim());
        booking.setPreferredDate(request.preferredDate());
        booking.setPreferredTime(request.preferredTime());
        booking.setPiercingType(request.piercingType().trim());
        booking.setNotes(request.message());

        Booking savedBooking = bookings.save(booking);
        if (smsEnabled) {
            sendBookingConfirmation(savedBooking);
        }
        return new BookingResponse(true, List.of(new SavedBooking(
                savedBooking.getId(), savedBooking.getReferenceCode())));
    }

    private void sendBookingConfirmation(Booking booking) {
        String message = "Stabbaby received your booking request for " + booking.getPreferredDate()
                + " at " + booking.getPreferredTime() + " (Manila time). Ref: " + booking.getReferenceCode() + ".";
        try {
            sms.sendSms(booking.getContactNumber(), message);
        } catch (SmsService.SmsException e) {
            log.warn("Booking {} saved. Confirmation SMS status: {} ({})",
                    booking.getId(), e.getStatus(), e.getMessage());
        }
    }

    public record BookingRequest(
            @JsonProperty("full_name") @NotBlank @Size(max = 100) String fullName,
            @JsonProperty("contact_number") @NotBlank @Size(max = 20) String contactNumber,
            @JsonProperty("preferred_date") @NotNull LocalDate preferredDate,
            @JsonProperty("preferred_time") @NotBlank @Pattern(regexp = "(1[0-2]|[1-9])(AM|PM)") String preferredTime,
            @JsonProperty("piercing_type") @NotBlank @Size(max = 20) String piercingType,
            @Size(max = 500) String message) {
    }

    public record BookingResponse(boolean success, List<SavedBooking> data) {
    }

    public record SavedBooking(Long id, @JsonProperty("reference_code") String referenceCode) {
    }
}
