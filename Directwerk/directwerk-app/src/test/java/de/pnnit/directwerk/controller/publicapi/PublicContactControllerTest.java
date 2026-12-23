package de.pnnit.directwerk.controller.publicapi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.fasterxml.jackson.databind.ObjectMapper;
import de.pnnit.directwerk.modules.marketing.ContactFormLimits;
import de.pnnit.directwerk.modules.marketing.ContactFormService;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class PublicContactControllerTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    void acceptsAUnicodeEscapedMessageWithinTheCharacterLimit() throws Exception {
        ContactFormService service = mock(ContactFormService.class);
        PublicContactController controller = new PublicContactController(service);
        String message = "\\u6f22".repeat(ContactFormLimits.MESSAGE_MAX);
        String altcha = "A".repeat(376);
        String json = "{\"name\":\"Jane\",\"email\":\"jane@example.com\",\"message\":\""
                + message + "\",\"altcha\":\"" + altcha + "\"}";

        var request = new ObjectMapper().readValue(json, PublicContactController.ContactRequest.class);

        assertThat(validator.validate(request)).isEmpty();
        assertThat(request.message()).isEqualTo("漢".repeat(ContactFormLimits.MESSAGE_MAX));
        var response = controller.submit(request);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        verify(service).submit(
                "Jane", "jane@example.com", "漢".repeat(ContactFormLimits.MESSAGE_MAX), altcha);
    }
}
