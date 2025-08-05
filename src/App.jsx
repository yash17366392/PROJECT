import React, { useState, useEffect, useRef } from 'react';
// Removed lucide-react as we are using emojis/text for icons.

// Helper function to convert a File object to a Base64 string
// This is crucial for sending images to the Gemini API.
const fileToBase64 = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result.split(',')[1]); // Get only the base64 part (data:image/jpeg;base64,BASE64_STRING)
    reader.onerror = (error) => reject(error);
  });
};

// Main App Component - Handles routing between Home and Category pages
const App = () => {
  // State to manage the current page ('home' or a specific category like 'skin')
  const [currentPage, setCurrentPage] = useState('home');

  // Function to navigate to a specific category page
  const navigateToCategory = (category) => {
    setCurrentPage(category);
  };

  // Function to navigate back to the home page
  const navigateToHome = () => {
    setCurrentPage('home');
  };

  // Main application layout
  return (
    <div className="app-container">
      
      {/* Navigation Bar */}
      <nav className="navbar">
        <button onClick={navigateToHome} className="nav-button">
          🏠 <span className="nav-text">Home</span>
        </button>
        {/* Placeholder for future Settings and About Us - currently disabled */}
        <button className="nav-button disabled" disabled>
          ⚙️ <span className="nav-text">Settings</span>
        </button>
        <button className="nav-button disabled" disabled>
          ℹ️ <span className="nav-text">About Us</span>
        </button>
      </nav>

      {/* Conditional rendering of pages */}
      {currentPage === 'home' ? (
        <HomePage navigateToCategory={navigateToCategory} />
      ) : (
        <CategoryPage category={currentPage} navigateToHome={navigateToHome} />
      )}
    </div>
  );
};

// Home Page Component - Displays the four categories
const HomePage = ({ navigateToCategory }) => {
  // Define the categories with their names and icons
  const categories = [
    { name: 'Skin', icon: '🐾' },
    { name: 'Teeth', icon: '🦷' },
    { name: 'Eyes', icon: '👁️' },
    { name: 'Wounds', icon: '🩹' },
  ];

  return (
    <div className="home-page">
      <div className="app-logo">🐶</div> {/* Simple emoji logo */}
      <h1 className="app-title">Dog Disease Predictor</h1>
      <p className="app-subtitle">
        Select a category to analyze potential health issues based on images.
      </p>

      {/* Category Grid */}
      <div className="category-grid">
        {categories.map((cat) => (
          <button
            key={cat.name}
            onClick={() => navigateToCategory(cat.name.toLowerCase())}
            className="category-card"
          >
            <span className="category-icon">{cat.icon}</span>
            <span className="category-name">{cat.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

// Category Page Component - Handles image upload and AI prediction
const CategoryPage = ({ category, navigateToHome }) => {
  const [selectedImage, setSelectedImage] = useState(null); // Stores the URL for image preview
  const [prediction, setPrediction] = useState(null); // Stores the AI prediction text
  const [isLoading, setIsLoading] = useState(false); // Manages loading state for AI prediction
  const [error, setError] = useState(null); // Stores any error messages
  const [showImageOptions, setShowImageOptions] = useState(false); // Controls visibility of camera/gallery options

  // Refs for hidden file input elements (used to trigger file selection programmatically)
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  // Function to handle image selection from input (camera or gallery)
  const handleImageChange = async (event) => {
    const file = event.target.files[0]; // Get the first selected file
    if (file) {
      setSelectedImage(URL.createObjectURL(file)); // Create a URL for image preview
      setShowImageOptions(false); // Hide the camera/gallery options
      setError(null); // Clear any previous errors

      // Convert the selected file to Base64 for sending to the Gemini API
      const base64Image = await fileToBase64(file);
      // Determine MIME type based on file type
      const mimeType = file.type;

      await handlePredict(base64Image, mimeType); // Trigger AI prediction
    }
  };

  // Function to trigger camera input click
  const triggerCameraInput = () => {
    // In a real browser, this would open the camera.
    // Permissions are typically requested by the browser itself.
    cameraInputRef.current.click();
  };

  // Function to trigger gallery input click
  const triggerGalleryInput = () => {
    galleryInputRef.current.click();
  };

  // Function to make API call with exponential backoff
  const makeApiCallWithRetry = async (apiUrl, payload, maxRetries = 3, initialDelay = 1000) => {
    let response;
    let result;
    let retryCount = 0;

    while (retryCount < maxRetries) {
      try {
        response = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (response.status === 429) { // Rate limit hit
          const delay = initialDelay * Math.pow(2, retryCount);
          console.warn(`Rate limit hit. Retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
          retryCount++;
          continue; // Try again
        }

        if (!response.ok) { // Other HTTP errors
          throw new Error(`API call failed with status: ${response.status} - ${response.statusText}`);
        }
        
        result = await response.json(); // Parse the JSON response
        return result; // Return result if successful
      } catch (e) {
        if (retryCount >= maxRetries - 1) {
          throw e; // Re-throw the error if max retries are reached
        }
        const delay = initialDelay * Math.pow(2, retryCount);
        console.error(`API call failed: ${e.message}. Retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        retryCount++;
      }
    }
    throw new Error("Max retries exceeded for API call.");
  };

  // Asynchronous function to handle the prediction logic using Gemini API
  const handlePredict = async (base64ImageData, mimeType) => {
    setPrediction(null); // Clear previous prediction
    setError(null); // Clear previous errors
    setIsLoading(true); // Set loading state to true

    const apiKey = "AIzaSyDe2znYAr4y8i0E9UUPtzLoB1GvEQKzaWk"; // <--- IMPORTANT: PASTE YOUR GOOGLE GEMINI API KEY HERE FOR LOCAL TESTING
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;

    try {
      // --- Step 1: Categorize the image content ---
      const categorizationPrompt = `
        Analyze the provided image. Is this a picture of a dog's skin, teeth, eyes, or a wound?
        Respond with only one word: 'Skin', 'Teeth', 'Eyes', or 'Wounds'. If it's none of these specific categories, respond with 'Other'.
      `;

      const categorizationPayload = {
        contents: [
          {
            role: "user",
            parts: [
              { text: categorizationPrompt },
              {
                inlineData: {
                  mimeType: mimeType,
                  data: base64ImageData
                }
              }
            ]
          }
        ],
      };

      const categorizationResult = await makeApiCallWithRetry(apiUrl, categorizationPayload);
      let detectedCategory = 'Other'; // Default to 'Other'
      if (categorizationResult.candidates && categorizationResult.candidates.length > 0 &&
          categorizationResult.candidates[0].content && categorizationResult.candidates[0].content.parts &&
          categorizationResult.candidates[0].content.parts.length > 0) {
        detectedCategory = categorizationResult.candidates[0].content.parts[0].text.trim();
      }

      // Normalize detected category for comparison
      const normalizedDetectedCategory = detectedCategory.toLowerCase();
      const normalizedSelectedCategory = category.toLowerCase();

      // Check for category mismatch or if image is 'Other'
      if (normalizedDetectedCategory !== normalizedSelectedCategory || normalizedDetectedCategory === 'other') {
        let message = '';
        if (normalizedDetectedCategory !== normalizedSelectedCategory && normalizedDetectedCategory !== 'other') {
          message = `It seems there might be a misunderstanding in the description. The provided image shows a dog's **${normalizedDetectedCategory}** area, not its ${normalizedSelectedCategory} area. Please upload an image that matches the selected category.`;
        } else { // normalizedDetectedCategory === 'other'
          message = `The provided image does not clearly show a dog's skin, teeth, eyes, or a wound. Please try uploading a clearer image of one of these specific areas.`;
        }
        setPrediction(message);
        setIsLoading(false); // Stop loading
        return; // EXIT FUNCTION EARLY - DO NOT PROCEED WITH ANALYSIS
      }

      // --- Step 2: Perform detailed analysis (ONLY if categories match) ---
      const analysisPrompt = `
Analyze the provided image of a dog's ${category} area. Based on visual cues, describe the most noticeable changes and suggest common, potential issues. Use simple, clear language. Provide information in three distinct, easy-to-read sections using bullet points:
1.  **Basic Details (What I See):** Briefly describe the main visual observations and what general conditions they might suggest.
2.  **Common Symptoms:** List typical symptoms a dog with such issues might show.
3.  **Immediate Steps (Until You See a Vet):** Give clear, actionable, and safe advice on what a pet owner can do immediately to provide temporary relief or prevent worsening, *especially if a vet is not immediately nearby*. Emphasize that these are not cures and professional veterinary care is essential.

**CRITICAL DISCLAIMER: This is a conceptual analysis and NOT a diagnosis. Always consult a licensed veterinarian for a proper diagnosis and treatment plan for your dog.**
      `;

      const analysisPayload = {
        contents: [
          {
            role: "user",
            parts: [
              { text: analysisPrompt },
              {
                inlineData: {
                  mimeType: mimeType,
                  data: base64ImageData
                }
              }
            ]
          }
        ],
      };

      const analysisResult = await makeApiCallWithRetry(apiUrl, analysisPayload);
      if (analysisResult.candidates && analysisResult.candidates.length > 0 &&
          analysisResult.candidates[0].content && analysisResult.candidates[0].content.parts &&
          analysisResult.candidates[0].content.parts.length > 0) {
        setPrediction(analysisResult.candidates[0].content.parts[0].text);
      } else {
        setError('Failed to get a valid analysis from the model. Please try again.');
        console.error("Malformed API response for analysis:", analysisResult);
      }
    } catch (e) {
      console.error("Error during prediction:", e);
      setError('An unexpected error occurred during prediction. Please try again later.');
    } finally {
      setIsLoading(false); // Always set loading to false when done
    }
  };

  return (
    <div className="category-page">
      <h2 className="category-title">{category} Analysis</h2>

      {/* Back button */}
      <button onClick={navigateToHome} className="back-button">
        ⬅️ Back to Categories
      </button>

      {/* Disclaimer section */}
      <div className="disclaimer-box">
        ⚠️ <span className="disclaimer-text">
          Disclaimer: This is a conceptual tool and NOT a substitute for professional veterinary advice. Always consult a licensed veterinarian for a proper diagnosis and treatment plan for your dog.
        </span>
      </div>

      {/* Image Upload Section */}
      <div className="image-upload-section">
        
        {/* Input for Camera (hidden) */}
        <input
          type="file"
          accept="image/*"
          capture="environment" // Suggests front or rear camera
          ref={cameraInputRef}
          onChange={handleImageChange}
          style={{ display: 'none' }} // Hide as we'll trigger it with a button
        />
        {/* Input for Gallery (hidden) */}
        <input
          type="file"
          accept="image/*"
          ref={galleryInputRef}
          onChange={handleImageChange}
          style={{ display: 'none' }} // Hide as we'll trigger it with a button
        />

        {/* Camera and Gallery Buttons */}
        <div className="camera-gallery-buttons">
          <button onClick={triggerCameraInput} className="upload-button camera-button">
            📸 Take Photo
          </button>
          <button onClick={triggerGalleryInput} className="upload-button gallery-button">
            🖼️ Upload from Gallery
          </button>
        </div>

        {/* Display selected image preview */}
        {selectedImage && (
          <div className="image-preview-container">
            <img src={selectedImage} alt="Selected Preview" className="image-preview" />
          </div>
        )}

        {/* Loading indicator */}
        {isLoading && (
          <div className="loading-indicator">
            <div className="spinner"></div>
            Analyzing image...
          </div>
        )}

        {/* Error message display */}
        {error && (
          <div className="error-message">
            <h3>Error</h3>
            <p>{error}</p>
          </div>
        )}
      </div>

      {/* Prediction Result Box */}
      {prediction && (
        <div className="prediction-results-box">
          <h3 className="prediction-title">Prediction Results</h3>
          {/* The result text is rendered directly as it's pre-formatted with newlines by the API. */}
          <div className="prediction-text" dangerouslySetInnerHTML={{ __html: prediction }}></div>
        </div>
      )}
    </div>
  );
};

export default App;
