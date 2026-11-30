import React, { useState, useEffect, useRef } from 'react';
import { STUDIO_HOURS, TIME_SLOTS, PIERCING_OPTIONS } from '../data/studioData';
import { studioApi } from '../services/api';
import { bookingApi, ApiError } from '../services/bookingApi';
import { BookingResponse } from '../types/booking';
import { DayAvailabilityResponse, UnavailableDateItem } from '../types/calendar';
import { BookingConfirmation } from './BookingConfirmation';

interface BookingSectionProps {
  selectedCategory: string;
  onClearSelectedCategory?: () => void;
  onShowToast: (success: boolean, msg?: string) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export function BookingSection({
  selectedCategory,
  onShowToast,
}: BookingSectionProps) {
  const [form, setForm] = useState({
    fullName: '',
    contactNumber: '',
    email: '',
    prefTime: '',
    piercingType: selectedCategory || '',
    notes: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<BookingResponse | null>(null);

  const [blockedDates, setBlockedDates] = useState<string[]>([]);
  const [fullyBookedDates, setFullyBookedDates] = useState<string[]>([]);
  const [unavailableDetails, setUnavailableDetails] = useState<Record<string, UnavailableDateItem>>({});
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  const [dayAvailability, setDayAvailability] = useState<DayAvailabilityResponse | null>(null);
  const [isLoadingAvailability, setIsLoadingAvailability] = useState(false);

  const calendarWrapperRef = useRef<HTMLDivElement>(null);
  const piercingSelectRef = useRef<HTMLSelectElement>(null);

  const refreshUnavailableDates = () => {
    studioApi.fetchUnavailableDates().then((res) => {
      setBlockedDates(res.blockedDates || []);
      setFullyBookedDates(res.fullyBookedDates || []);
      const detailsMap: Record<string, UnavailableDateItem> = {};
      if (res.details) {
        res.details.forEach((item) => {
          detailsMap[item.date] = item;
        });
      }
      setUnavailableDetails(detailsMap);
    });
  };

  useEffect(() => {
    refreshUnavailableDates();
  }, []);

  useEffect(() => {
    if (selectedCategory) {
      setForm((prev) => ({ ...prev, piercingType: selectedCategory }));
      if (piercingSelectRef.current) {
        piercingSelectRef.current.style.borderColor = 'var(--pink-main)';
        piercingSelectRef.current.style.boxShadow = '0 0 15px rgba(232, 107, 168, 0.4)';
        setTimeout(() => {
          if (piercingSelectRef.current) {
            piercingSelectRef.current.style.borderColor = '';
            piercingSelectRef.current.style.boxShadow = '';
          }
        }, 2500);
      }
    }
  }, [selectedCategory]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (calendarWrapperRef.current && !calendarWrapperRef.current.contains(e.target as Node)) {
        setCalendarOpen(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const month = currentDate.getMonth();
  const year = currentDate.getFullYear();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  function prevMonth() {
    setCurrentDate(new Date(year, month - 1, 1));
  }

  function nextMonth() {
    setCurrentDate(new Date(year, month + 1, 1));
  }

  async function handleSelectDay(dayNum: number) {
    const chosen = new Date(year, month, dayNum);
    chosen.setHours(0, 0, 0, 0);
    setSelectedDate(chosen);
    setCalendarOpen(false);

    const yStr = chosen.getFullYear();
    const mStr = String(chosen.getMonth() + 1).padStart(2, '0');
    const dStr = String(chosen.getDate()).padStart(2, '0');
    const dateStr = `${yStr}-${mStr}-${dStr}`;

    setIsLoadingAvailability(true);
    try {
      const avail = await studioApi.fetchDayAvailability(dateStr);
      setDayAvailability(avail);
      if (avail && form.prefTime) {
        const matchingSlot = avail.slots?.find((s) => s.time === form.prefTime);
        if (matchingSlot && !matchingSlot.available) {
          setForm((prev) => ({ ...prev, prefTime: '' }));
        }
      }
    } finally {
      setIsLoadingAvailability(false);
    }
  }

  const formattedDateValue = selectedDate
    ? `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}`
    : '';

  const displayDateText = selectedDate
    ? `${MONTH_NAMES[selectedDate.getMonth()]} ${selectedDate.getDate()}, ${selectedDate.getFullYear()}`
    : '';

  function handleFormChange(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formattedDateValue) {
      onShowToast(false, 'Please pick your preferred date ✦');
      return;
    }

    setIsSubmitting(true);
    try {
      const booking = await bookingApi.createBooking({
        fullName: form.fullName.trim(),
        contactNumber: form.contactNumber.trim(),
        email: form.email.trim() || undefined,
        preferredDate: formattedDateValue,
        preferredTime: form.prefTime,
        piercingType: form.piercingType,
        notes: form.notes.trim() || undefined,
      });

      setConfirmation(booking);
      onShowToast(true);
      setForm({
        fullName: '',
        contactNumber: '',
        email: '',
        prefTime: '',
        piercingType: '',
        notes: '',
      });
      setSelectedDate(null);
      setDayAvailability(null);
      refreshUnavailableDates();
    } catch (err) {
      if (err instanceof ApiError) {
        const firstFieldError = err.fieldErrors
          ? Object.values(err.fieldErrors)[0]
          : undefined;
        onShowToast(false, firstFieldError ?? err.message);
      } else {
        onShowToast(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section id="book" className="booking-cinematic section-dark">
      <div className="booking-layout">
        <div className="booking-info fade-up">
          <h2 className="section-title-split">
            Reserve Your<br />
            <span className="highlight-italic">Spot ✦</span>
          </h2>

          <div className="studio-hours">
            {STUDIO_HOURS.map((hour) => (
              <div key={hour.days} className="hour-block">
                <div className="days">{hour.days}</div>
                <div className="time">{hour.time}</div>
              </div>
            ))}
          </div>

          <div className="booking-watermark">
            <svg>
              <use href="#double-ring-svg"></use>
            </svg>
          </div>
        </div>

        <div className="booking-form-wrapper fade-up delay-1">
          <div className="glowing-border"></div>

          {confirmation ? (
            <BookingConfirmation
              booking={confirmation}
              onBookAnother={() => setConfirmation(null)}
            />
          ) : (
            <form id="bookingForm" className="booking-form-dark" onSubmit={handleSubmit}>
              <div className="form-group">
                <label htmlFor="fullName">Full Name</label>
                <input
                  type="text"
                  id="fullName"
                  name="fullName"
                  className="form-control"
                  required
                  placeholder="Babe Smith"
                  value={form.fullName}
                  onChange={handleFormChange}
                />
              </div>

              <div className="form-group">
                <label htmlFor="contactNumber">Contact Number</label>
                <input
                  type="tel"
                  id="contactNumber"
                  name="contactNumber"
                  className="form-control"
                  required
                  placeholder="0912 345 6789"
                  value={form.contactNumber}
                  onChange={handleFormChange}
                />
              </div>

              <div className="form-group">
                <label htmlFor="email">Email</label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  className="form-control"
                  placeholder="babesmith@email.com"
                  value={form.email}
                  onChange={handleFormChange}
                />
              </div>

              <div
                className="form-group"
                style={{ position: 'relative' }}
                id="calendar-wrapper"
                ref={calendarWrapperRef}
              >
                <label htmlFor="prefDateDisplay">Preferred Date</label>
                <input
                  type="text"
                  id="prefDateDisplay"
                  className="form-control"
                  placeholder="Select a date"
                  readOnly
                  style={{ cursor: 'pointer' }}
                  value={displayDateText}
                  onClick={() => setCalendarOpen((prev) => !prev)}
                />
                <input type="hidden" id="prefDate" name="prefDate" value={formattedDateValue} />

                <div
                  className={`custom-calendar ${calendarOpen ? '' : 'hidden-calendar'}`}
                  id="booking-calendar"
                >
                  <div className="calendar-header">
                    <button
                      type="button"
                      className="calendar-nav prev-month"
                      aria-label="Previous Month"
                      onClick={prevMonth}
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="15 18 9 12 15 6"></polyline>
                      </svg>
                    </button>
                    <div className="calendar-title">
                      {MONTH_NAMES[month]} {year}
                    </div>
                    <button
                      type="button"
                      className="calendar-nav next-month"
                      aria-label="Next Month"
                      onClick={nextMonth}
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="9 18 15 12 9 6"></polyline>
                      </svg>
                    </button>
                  </div>

                  <div className="calendar-weekdays">
                    <span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span>
                  </div>

                  <div className="calendar-days" id="calendar-days">
                    {Array.from({ length: firstDay }).map((_, i) => (
                      <div key={`empty-${i}`} className="calendar-day empty"></div>
                    ))}

                    {Array.from({ length: daysInMonth }).map((_, i) => {
                      const dayNum = i + 1;
                      const cellDate = new Date(year, month, dayNum);
                      cellDate.setHours(0, 0, 0, 0);

                      const yStr = cellDate.getFullYear();
                      const mStr = String(cellDate.getMonth() + 1).padStart(2, '0');
                      const dStr = String(cellDate.getDate()).padStart(2, '0');
                      const dateStr = `${yStr}-${mStr}-${dStr}`;

                      const isPast = cellDate.getTime() < today.getTime();
                      const isBlocked = blockedDates.includes(dateStr);
                      const isFullyBooked = fullyBookedDates.includes(dateStr);
                      const isDisabled = isPast || isBlocked || isFullyBooked;
                      const isToday = cellDate.getTime() === today.getTime();
                      const isSelected = selectedDate && cellDate.getTime() === selectedDate.getTime();

                      let tooltip = '';
                      if (isPast) {
                        tooltip = 'Past date';
                      } else if (isBlocked) {
                        const reason = unavailableDetails[dateStr]?.reason;
                        tooltip = reason ? `Studio Closed: ${reason}` : 'Studio closed on this date';
                      } else if (isFullyBooked) {
                        tooltip = 'Fully Booked (All slots taken)';
                      } else {
                        tooltip = 'Available for booking';
                      }

                      return (
                        <div
                          key={`day-${dayNum}`}
                          className={`calendar-day ${isDisabled ? 'disabled' : ''} ${isBlocked ? 'blocked' : ''} ${isFullyBooked ? 'fully-booked' : ''} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`}
                          title={tooltip}
                          onClick={() => !isDisabled && handleSelectDay(dayNum)}
                        >
                          {dayNum}
                        </div>
                      );
                    })}
                  </div>

                  <div className="calendar-legend">
                    <span className="calendar-legend-item">
                      <span className="calendar-legend-dot dot-blocked"></span> Closed
                    </span>
                    <span className="calendar-legend-item">
                      <span className="calendar-legend-dot dot-booked"></span> Fully Booked
                    </span>
                  </div>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="prefTime">Preferred Time</label>
                <select
                  id="prefTime"
                  name="prefTime"
                  className="form-control"
                  required
                  value={form.prefTime}
                  onChange={handleFormChange}
                  disabled={!selectedDate || isLoadingAvailability}
                >
                  <option value="" disabled>
                    {!selectedDate
                      ? 'Select a date first'
                      : isLoadingAvailability
                      ? 'Checking slot availability...'
                      : 'Select a time'}
                  </option>
                  {TIME_SLOTS.map((time) => {
                    const slot = dayAvailability?.slots?.find((s) => s.time === time);
                    const isTaken = slot ? !slot.available : false;
                    const isWalkIn = slot ? slot.walkInHour : false;

                    let label = time;
                    if (isTaken) {
                      label = `${time} (Taken)`;
                    } else if (isWalkIn) {
                      label = `${time} ✦ Walk-in window`;
                    }

                    return (
                      <option key={time} value={time} disabled={isTaken}>
                        {label}
                      </option>
                    );
                  })}
                </select>
                {dayAvailability?.walkInDay && (
                  <div className="walkin-notice">
                    <span className="walkin-icon">✦</span>
                    <span>
                      <strong>Walk-in Window:</strong> Studio walk-ins welcome 3PM — 7PM today alongside scheduled appointments.
                    </span>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label htmlFor="piercingType">Piercing Type</label>
                <select
                  id="piercingType"
                  name="piercingType"
                  className="form-control"
                  required
                  ref={piercingSelectRef}
                  value={form.piercingType}
                  onChange={handleFormChange}
                >
                  <option value="" disabled>What are we adorning?</option>
                  {PIERCING_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="notes">Message / Notes</label>
                <textarea
                  id="notes"
                  name="notes"
                  className="form-control"
                  placeholder="Any inspiration or questions?"
                  value={form.notes}
                  onChange={handleFormChange}
                ></textarea>
              </div>

              <button type="submit" className="btn btn-primary btn-submit" disabled={isSubmitting}>
                {isSubmitting ? 'Booking...' : 'Book Now ✦'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
