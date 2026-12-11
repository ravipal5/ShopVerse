package com.shopverse.monitoring;

import io.sentry.Hint;
import io.sentry.SentryEvent;
import io.sentry.protocol.Request;
import io.sentry.protocol.SentryException;
import io.sentry.protocol.User;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;

class ErrorTrackingConfigTest {
    private final io.sentry.SentryOptions.BeforeSendCallback sanitize = new ErrorTrackingConfig().sanitizeErrorEvent();

    @Test
    void dropsExpectedClientErrorsButKeepsServerErrors() {
        var invalidRequest = new SentryEvent(new ResponseStatusException(HttpStatus.BAD_REQUEST));
        var serverFailure = new SentryEvent(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE));

        assertNull(sanitize.execute(invalidRequest, new Hint()));
        assertSame(serverFailure, sanitize.execute(serverFailure, new Hint()));
    }

    @Test
    void removesCustomerDataAndKeepsTheExceptionType() {
        var event = new SentryEvent(new IllegalStateException("private data"));
        var exception = new SentryException();
        exception.setType("IllegalStateException");
        exception.setValue("private data");
        event.setExceptions(List.of(exception));
        event.setRequest(new Request());
        event.setUser(new User());
        event.setExtra("email", "shopper@example.test");
        event.setTransaction("/orders/123");

        var sanitized = sanitize.execute(event, new Hint());

        assertNull(sanitized.getRequest());
        assertNull(sanitized.getUser());
        assertNull(sanitized.getExtras());
        assertNull(sanitized.getTransaction());
        assertNull(sanitized.getExceptions().getFirst().getValue());
        assertEquals("IllegalStateException", sanitized.getExceptions().getFirst().getType());
        assertEquals("backend", sanitized.getTag("component"));
    }
}
