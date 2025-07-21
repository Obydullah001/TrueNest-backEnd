const express = require("express");
const cors = require("cors");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const { default: Stripe } = require("stripe");
require("dotenv").config();
const stripe = Stripe(process.env.PAYMENT_GATEWAY_KEY);

const app = express();
const port = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.b6nzmpu.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    await client.connect();
    const db = client.db("propertyDB");
    const propertyCollection = db.collection("properties");
    const usersCollection = db.collection("users");
    const reviewCollection = db.collection("reviews");
    const wishListCollection = db.collection("wishList");
    const offersCollection = db.collection("offers");

    // Get all properties
    app.get("/properties", async (req, res) => {
      const result = await propertyCollection.find().toArray();
      res.send(result);
    });

   app.post("/properties", async (req, res) => {
  try {
    const property = req.body;

    // Optional: Validate required fields
    if (!property.title || !property.location || !property.image || !property.agentName || !property.agentEmail || !property.startingPrice || !property.endingPrice) {
      return res.status(400).send({ error: "Missing required fields" });
    }

    property.createdAt = new Date();

    const result = await propertyCollection.insertOne(property);
    res.status(201).send({
      message: "Property added successfully",
      insertedId: result.insertedId,
    });
  } catch (error) {
    console.error("Error adding property:", error);
    res.status(500).send({ error: "Internal server error" });
  }
});

// Get all properties added by a specific agent
app.get('/properties/agent/:agentId', async (req, res) => {
  try {
    const { agentId } = req.params;
    const result = await propertyCollection.find({ agentId }).toArray();
    res.send(result);
  } catch (err) {
    res.status(500).send({ error: 'Server error fetching agent properties' });
  }
});

// Update a property
app.patch('/properties/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // ✅ Validate ID format
    if (!ObjectId.isValid(id)) {
      return res.status(400).send({ error: 'Invalid property ID' });
    }

    const updateFields = req.body;

    // ✅ Sanitize empty payload
    if (Object.keys(updateFields).length === 0) {
      return res.status(400).send({ error: 'No update fields provided' });
    }

    // ✅ Check if the property exists first
    const existing = await propertyCollection.findOne({ _id: new ObjectId(id) });
    if (!existing) {
      return res.status(404).send({ error: 'Property not found' });
    }

    // ✅ Perform the update
    const result = await propertyCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: updateFields }
    );

    res.send({
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      message:
        result.modifiedCount > 0
          ? 'Property updated successfully'
          : 'No changes detected',
    });
  } catch (err) {
    console.error('Error updating property:', err);
    res.status(500).send({ error: 'Internal server error' });
  }
});


app.get('/properties/:id', async (req, res) => {
  try {
    const id = req.params.id;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid property ID' });
    }

    const property = await db.collection('properties').findOne({ _id: new ObjectId(id) });

    if (!property) {
      return res.status(404).json({ error: 'Property not found' });
    }

    res.json(property);
  } catch (err) {
    console.error('Error fetching property by ID:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete a property
app.delete('/properties/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await propertyCollection.deleteOne({ _id: new ObjectId(id) });
    res.send({ result });
  } catch (err) {
    res.status(500).send({ error: 'Server error deleting property' });
  }
});



    // Create or update user
    app.post("/users", async (req, res) => {
      try {
        const user = req.body;
        const query = { email: user.email };

        const existingUser = await usersCollection.findOne(query);

        if (existingUser) {
          await usersCollection.updateOne(query, {
            $set: { lastLogin: new Date() },
          });
          return res
            .status(200)
            .send({ message: "User already exists. Last login updated." });
        }

        const newUser = {
          ...user,
          role: "user",
          createdAt: new Date(),
          lastLogin: new Date(),
        };

        const result = await usersCollection.insertOne(newUser);
        res.status(201).send({ message: "New user created", result });
      } catch (error) {
        console.error("Error in POST /users:", error);
        res.status(500).send({ error: "Internal Server Error" });
      }
    });

    // PATCH /users/role/:id
    app.patch("/users/role/:id", async (req, res) => {
      try {
        const { id } = req.params;
        const { role } = req.body;
        const filter = { _id: new ObjectId(id) };

        const updateDoc = {
          $set: { role },
        };

        const result = await usersCollection.updateOne(filter, updateDoc);
        res.send({ message: `User role updated to ${role}`, result });
      } catch (error) {
        console.error("Error updating role:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    // get role by email 
    // GET /users/role/:email
app.get('/users/role/:email', async (req, res) => {
  const { email } = req.params;
  try {
    const user = await usersCollection.findOne({ email });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ role: user.role });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});


    // PATCH /users/fraud/:id
    app.patch("/users/fraud/:id", async (req, res) => {
      try {
        const { id } = req.params;
        const filter = { _id: new ObjectId(id) };

        // Mark user as fraud
        await usersCollection.updateOne(filter, { $set: { fraud: true } });

        // Delete their properties
        const deleteResult = await propertyCollection.deleteMany({
          agentId: id,
        });

        res.send({
          message: "Marked as fraud and properties deleted",
          deletedCount: deleteResult.deletedCount,
        });
      } catch (error) {
        console.error("Error marking fraud:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    // DELETE /users/:id
    app.delete("/users/:id", async (req, res) => {
      try {
        const { id } = req.params;
        const filter = { _id: new ObjectId(id) };

        const result = await usersCollection.deleteOne(filter);
        res.send({ message: "User deleted", result });
      } catch (error) {
        console.error("Error deleting user:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    // Get all users
    app.get("/users", async (req, res) => {
      const result = await usersCollection.find().toArray();
      res.send(result);
    });


    //post reviews of users 
app.post("/reviews", async (req, res) => {
  try {
    const { propertyId, reviewerEmail, reviewerName, comment, rating,  propertyTitle,agentName ,propertyImage } = req.body;

    if (
      !propertyId ||
      !reviewerEmail ||
      !reviewerName ||
      !comment ||
      typeof rating !== "number"
    ) {
      return res.status(400).json({ error: "Missing or invalid fields." });
    }

    const propertyObjId = new ObjectId(propertyId);

    // 🔍 Check if the user already reviewed this property
    const existingReview = await reviewCollection.findOne({
      propertyId: propertyObjId,
      reviewerEmail,
    });

    if (existingReview) {
      return res.status(409).json({ error: "You have already reviewed this property." });
    }

    const newReview = {
      propertyId: propertyObjId,
      reviewerEmail,
      reviewerName,
      propertyTitle,
      propertyImage,
      agentName,
      comment,
      rating,
      date: new Date(),
    };

    const result = await reviewCollection.insertOne(newReview);

    res.status(201).json({ message: "Review added", insertedId: result.insertedId });
  } catch (err) {
    console.error("Error posting review:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// get reviews of the property specifically
app.get("/reviews/property/:propertyId", async (req, res) => {
  try {
    const propertyId = req.params.propertyId;

    if (!ObjectId.isValid(propertyId)) {
      return res.status(400).json({ error: "Invalid property ID" });
    }

    const reviews = await reviewCollection
      .find({ propertyId: new ObjectId(propertyId) })
      .sort({ date: -1 }) // most recent first
      .toArray();

    res.json(reviews);
  } catch (err) {
    console.error("Error fetching reviews:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// get reviews of the user based on Email 
app.get("/reviews/user/:email", async (req, res) => {
  try {
    const email = req.params.email;
    const result = await reviewCollection.find({ reviewerEmail: email }).toArray();
    res.send(result);
  } catch (error) {
    res.status(500).send({ error: "Something went wrong" });
  }
});

// Delete Specific reviews 
app.delete("/reviews/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const result = await reviewCollection.deleteOne({ _id: new ObjectId(id) });
    res.send(result);
  } catch (error) {
    res.status(500).send({ error: "Delete failed" });
  }
});


// wishList Related Apis
app.post("/wishlist", async (req, res) => {
  try {
    const wishlist = req.body;

    const exists = await wishListCollection.findOne({
      userEmail: wishlist.userEmail,
      propertyId: wishlist.propertyId
    });

    if (exists) {
      return res.status(400).send({ message: "Already wishlisted" });
    }

    const result = await wishListCollection.insertOne(wishlist);
    res.send(result);
  } catch (err) {
    res.status(500).send(err.message);
  }
});


app.get("/wishlist/:email", async (req, res) => {
  const email = req.params.email;
  const result = await wishListCollection.find({ userEmail: email }).toArray();
  res.send(result);
});

app.delete("/wishlist/:id", async (req, res) => {
  const id = req.params.id;
  const result = await wishListCollection.deleteOne({ _id: new ObjectId(id) });
  res.send(result);
});

//make Offer Route

app.post("/offers", async (req, res) => {
  try {
    const offer = req.body;

    if (!offer.propertyId || !offer.offerAmount || !offer.buyerEmail) {
      return res.status(400).send({ message: "Missing required fields." });
    }

    // Save to offers collection
    const result = await offersCollection.insertOne({
      ...offer,
      status: "pending", // default status
      createdAt: new Date(),
    });
    

    res.send(result);
  } catch (error) {
    console.error("Error adding offer:", error);
    res.status(500).send({ message: "Internal server error." });
  }
});



app.get('/offers/buyer/:email', async (req, res) => {
  try {
    const email = req.params.email;
    const offers = await offersCollection.find({ buyerEmail: email }).toArray();
    res.json(offers);
  } catch (err) {
    console.error('Error fetching buyer offers:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.get('/offers/agent/:email', async(req, res) => {
  try{
    const email = req.params.email;
    const offers = await offersCollection.find({ agentEmail: email}).toArray();
    res.send(offers);
  }catch (err) {
    console.error('Error fetching offers:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
})

  // PATCH: Accept or reject a single offer
    app.patch('/offers/:id', async (req, res) => {
      try {
        const { id } = req.params;
        const { status, propertyId } = req.body;

        if (!['accepted', 'rejected'].includes(status)) {
          return res.status(400).json({ error: 'Invalid status' });
        }

        // Update only the selected offer
        const result = await offersCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { status } }
        );

        // Only if accepted, reject all other offers for the same property
        if (status === 'accepted' && propertyId) {
          await offersCollection.updateMany(
            {
              propertyId: propertyId,
              _id: { $ne: new ObjectId(id) },
              status: 'pending'
            },
            {
              $set: { status: 'rejected' }
            }
          );
        }

        res.send(result);
      } catch (err) {
        console.error('Error updating offer status:', err);
        res.status(500).json({ error: 'Internal Server Error' });
      }
    });

    app.get('/offers', async (req, res)=>{
      const result = await offersCollection.find().toArray();
      res.send(result)
    })


    // PATCH: Reject all other offers for the same property
    // app.patch('/offers/reject-others', async (req, res) => {
    //   try {
    //     const { propertyId, excludeId } = req.body;
    //     console.log(req.body, 'gdggd');
        

    //     if (!propertyId || !excludeId) {
    //       return res.status(400).json({ message: 'Missing propertyId or excludeId' });
    //     }

    //     // propertyId is a string, excludeId is an ObjectId
    //     const result = await offersCollection.updateMany(
    //       {
    //         propertyId: propertyId, // string match
    //         _id: { $ne: new ObjectId(excludeId) },
    //         status: 'pending'
    //       },
    //       {
    //         $set: { status: 'rejected' }
    //       }
    //     );

    //     res.send(result);
    //   } catch (error) {
    //     console.error('Error rejecting other offers:', error);
    //     res.status(500).json({ message: 'Internal server error' });
    //   }
    // });

// get id based on id 
app.get('/offers/payment/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const offer = await offersCollection.findOne({ _id: new ObjectId(id) });

    if (!offer) {
      return res.status(404).json({ error: 'Offer not found' });
    }

    res.json(offer);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});



//update id when transaction is bought
app.patch('/offers/payment/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { transactionId } = req.body;

    const result = await offersCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { status: 'bought', transactionId } }
    );

    res.json({ success: result.modifiedCount > 0 });
  } catch (err) {
    console.error('Error updating payment:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.post("/create-payment-intent", async (req, res) => {
  const { amount } = req.body;

  try {
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amount * 100, // Stripe expects amount in cents
      currency: "usd",
      payment_method_types: ["card"],
    });

    res.send({
      clientSecret: paymentIntent.client_secret,
    });
  } catch (err) {
    console.error("Error creating payment intent:", err);
    res.status(500).send({ error: "Failed to create payment intent" });
  }
});

// create an api for sold properties
app.get('/sold-properties/:agentEmail', async (req, res) => {
  const {agentEmail}= req.params;
  const soldOffices = await offersCollection.find({
    agentEmail ,
    status: 'bought',
  }).toArray();
  res.send(soldOffices)
})

t





    // Ping MongoDB
    await client.db("admin").command({ ping: 1 });
    console.log("pinged your deployment , ✅ Connected to MongoDB!");
  } finally {
    // Don't close client to keep server running
    // await client.close();
  }
}
run().catch(console.dir);

// Base route
app.get("/", (req, res) => {
  res.send("TrueNest Server is running");
});

app.listen(port, () => {
  console.log(`🚀 Server nesting on port ${port}`);
});
